interface Env {
  DB: D1Database;
  APP_URL: string;
  ENTRA_TENANT_ID: string;
  GRAPH_CLIENT_ID?: string;
  GRAPH_CLIENT_SECRET?: string;
  MAIL_SENDER?: string; // mailbox the app sends as, e.g. hr-communication@invendis.com
  REMINDER_AFTER_DAYS: string;
}

interface OutboxRow {
  id: number;
  to_addresses: string;
  subject: string;
  html: string;
  attempts: number;
}

const MAX_ATTEMPTS = 5;

async function graphToken(env: Env): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${env.ENTRA_TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.GRAPH_CLIENT_ID!,
      client_secret: env.GRAPH_CLIENT_SECRET!,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function sendMail(env: Env, token: string, row: OutboxRow): Promise<void> {
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env.MAIL_SENDER!)}/sendMail`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: row.subject,
          body: { contentType: 'HTML', content: row.html },
          toRecipients: row.to_addresses.split(',').map((address) => ({ emailAddress: { address } })),
        },
        saveToSentItems: true,
      }),
    },
  );
  if (res.status !== 202) throw new Error(`sendMail ${res.status}: ${await res.text()}`);
}

export async function flushOutbox(env: Env): Promise<{ sent: number; failed: number }> {
  if (!env.GRAPH_CLIENT_ID || !env.GRAPH_CLIENT_SECRET || !env.MAIL_SENDER) {
    console.log('Graph mail not configured; leaving emails queued');
    return { sent: 0, failed: 0 };
  }
  const { results } = await env.DB.prepare(
    `SELECT id, to_addresses, subject, html, attempts FROM email_outbox WHERE status = 'queued' ORDER BY id LIMIT 25`,
  ).all<OutboxRow>();
  if (results.length === 0) return { sent: 0, failed: 0 };

  const token = await graphToken(env);
  let sent = 0;
  let failed = 0;
  for (const row of results) {
    try {
      await sendMail(env, token, row);
      await env.DB.prepare(
        `UPDATE email_outbox SET status = 'sent', sent_at = datetime('now'), attempts = attempts + 1 WHERE id = ?`,
      )
        .bind(row.id)
        .run();
      sent++;
    } catch (e) {
      const status = row.attempts + 1 >= MAX_ATTEMPTS ? 'failed' : 'queued';
      await env.DB.prepare(
        `UPDATE email_outbox SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?`,
      )
        .bind(status, String(e).slice(0, 500), row.id)
        .run();
      failed++;
    }
  }
  return { sent, failed };
}

/** Queues one reminder per approver for steps pending longer than REMINDER_AFTER_DAYS. TODO: count working days only. */
export async function queueReminders(env: Env): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT e.email, COUNT(*) AS n
     FROM request_steps s
     JOIN leave_requests r ON r.id = s.request_id AND r.status = 'pending'
     JOIN employees e ON e.id = s.approver_id
     WHERE s.status = 'pending' AND r.created_at <= datetime('now', ?)
     GROUP BY e.email`,
  )
    .bind(`-${Number(env.REMINDER_AFTER_DAYS)} days`)
    .all<{ email: string; n: number }>();
  if (results.length === 0) return 0;
  await env.DB.batch(
    results.map((r) =>
      env.DB.prepare(
        `INSERT INTO email_outbox (event, to_addresses, subject, html) VALUES ('reminder', ?, ?, ?)`,
      ).bind(
        r.email,
        `Reminder: ${r.n} leave request(s) waiting for you`,
        `<p>You have ${r.n} leave request(s) waiting for approval.</p><p><a href="${env.APP_URL}/approvals">Review in the portal</a></p>`,
      ),
    ),
  );
  return results.length;
}

const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * Monthly quota leave (ML: 1 day a month for women). Once per month, on the first daily run of the month:
 * the previous month's unused days lapse, then this month's quota is credited. Idempotent through job_runs
 * (the claim is in the same batch as the ledger entries), so a retried or duplicated cron does nothing.
 */
export async function monthlyQuota(
  env: Env,
): Promise<{ period: string; credited: number; lapsed: number } | null> {
  const today = istToday();
  const period = today.slice(0, 7); // YYYY-MM
  const done = await env.DB.prepare(`SELECT 1 FROM job_runs WHERE job = 'monthly-quota' AND period = ?`)
    .bind(period)
    .first();
  if (done) return null;

  const year = Number(period.slice(0, 4));
  const prev = new Date(Date.UTC(year, Number(period.slice(5, 7)) - 2, 1)); // first day of previous month
  const prevYear = prev.getUTCFullYear();
  const prevEnd = new Date(Date.UTC(year, Number(period.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);

  // leftover = what was still unused at the end of last month: ledger entries dated up to then (leave
  // debits dated by the leave itself, not the approval), minus requests for last month still pending.
  // alreadyCredited guards the first run after deployment if HR credited this month by hand.
  const { results } = await env.DB.prepare(
    `SELECT t.code, t.monthly_quota AS quota, e.id AS employeeId,
            COALESCE((SELECT SUM(l.days) FROM leave_ledger l LEFT JOIN leave_requests r ON r.id = l.request_id
                      WHERE l.employee_id = e.id AND l.leave_type = t.code AND l.year = ?1
                        AND COALESCE(r.from_date, l.entry_date) <= ?2), 0)
          - COALESCE((SELECT SUM(r.days) FROM leave_requests r
                      WHERE r.employee_id = e.id AND r.leave_type = t.code AND r.status = 'pending'
                        AND r.from_date <= ?2 AND substr(r.from_date, 1, 4) = CAST(?1 AS TEXT)), 0) AS leftover,
            EXISTS (SELECT 1 FROM leave_ledger l WHERE l.employee_id = e.id AND l.leave_type = t.code
                      AND l.entry_type = 'credit' AND l.entry_date >= ?3) AS alreadyCredited
     FROM leave_types t
     JOIN employees e ON e.employment_status <> 'exited'
       AND (t.gender_only IS NULL OR t.gender_only = e.gender)
       AND (t.allow_probation = 1 OR e.employment_status <> 'probation')
     WHERE t.active = 1 AND t.monthly_quota IS NOT NULL`,
  )
    .bind(prevYear, prevEnd, `${period}-01`)
    .all<{ code: string; quota: number; employeeId: number; leftover: number; alreadyCredited: number }>();

  const entries: { e: number; t: string; y: number; d: string; k: string; days: number; note: string }[] = [];
  for (const r of results) {
    if (r.leftover > 0)
      entries.push({
        e: r.employeeId,
        t: r.code,
        y: prevYear,
        d: prevEnd,
        k: 'lapse',
        days: -r.leftover,
        note: `Unused ${r.code} lapses at month end`,
      });
    if (!r.alreadyCredited)
      entries.push({
        e: r.employeeId,
        t: r.code,
        y: year,
        d: today,
        k: 'credit',
        days: r.quota,
        note: `Monthly ${r.code} quota ${period}`,
      });
  }
  const summary = {
    period,
    credited: entries.filter((x) => x.k === 'credit').length,
    lapsed: entries.filter((x) => x.k === 'lapse').length,
  };
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO job_runs (job, period, summary) VALUES ('monthly-quota', ?, ?)`).bind(
        period,
        JSON.stringify(summary),
      ),
      env.DB.prepare(
        `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note)
         SELECT json_extract(value, '$.e'), json_extract(value, '$.t'), json_extract(value, '$.y'), json_extract(value, '$.d'),
                json_extract(value, '$.k'), json_extract(value, '$.days'), json_extract(value, '$.note')
         FROM json_each(?)`,
      ).bind(JSON.stringify(entries)),
    ]);
  } catch (e) {
    if (String(e).includes('UNIQUE')) return null; // another run got there first
    throw e;
  }
  return summary;
}

/** Deletes expired sign-in sessions and password links (kept 30 days for the audit trail). */
export async function cleanupAuth(env: Env): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`),
    env.DB.prepare(`DELETE FROM password_tokens WHERE expires_at < datetime('now', '-30 days')`),
  ]);
}

export default {
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (event.cron === '30 3 * * *') {
      ctx.waitUntil(queueReminders(env));
      ctx.waitUntil(cleanupAuth(env));
      // Runs daily but acts once a month (first run of the month), so a missed day catches up.
      ctx.waitUntil(monthlyQuota(env).then((r) => r && console.log('monthly quota', r)));
    }
    ctx.waitUntil(flushOutbox(env).then((r) => console.log('outbox', r)));
  },
} satisfies ExportedHandler<Env>;
