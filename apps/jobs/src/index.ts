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
    }
    ctx.waitUntil(flushOutbox(env).then((r) => console.log('outbox', r)));
  },
} satisfies ExportedHandler<Env>;
