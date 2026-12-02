// Year-end: close leave year Y and open Y+1 for every active employee.
//   CL: closing balance lapses (negative resets to 0); Y+1 gets the annual credit unless on probation.
//   PL: closing carries forward up to the cap; the rest lapses; Y+1 also gets 1.5 days per 20 days worked in Y.
// Rules live in @portal/leave-rules (tested); this file gathers the numbers and writes the ledger in one batch.

import { workingDays, yearEnd } from '@portal/leave-rules';
import type { YearEndLine, YearEndPreview } from '@portal/shared';
import type { CurrentUser, Env } from '../env';
import { fail } from '../lib/http';
import { auditStmt } from '../repos/outbox';

interface Emp {
  id: number;
  fullName: string;
  status: string;
  joinedOn: string;
  exitedOn: string | null;
  weeklyOff: string;
  locationId: number | null;
}

export async function preview(env: Env, year: number): Promise<YearEndPreview> {
  const db = env.DB;
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const [emps, bal, taken, hols, pend, run, cfg] = await db.batch([
    db
      .prepare(
        `SELECT id, full_name AS fullName, employment_status AS status, joined_on AS joinedOn, exited_on AS exitedOn,
              weekly_off AS weeklyOff, location_id AS locationId
       FROM employees WHERE employment_status <> 'exited' AND joined_on <= ? ORDER BY full_name`,
      )
      .bind(end),
    db
      .prepare(
        `SELECT employee_id AS id, leave_type AS t, SUM(days) AS net FROM leave_ledger WHERE year = ? GROUP BY 1, 2`,
      )
      .bind(year),
    db
      .prepare(
        `SELECT employee_id AS id, SUM(days) AS d FROM leave_requests
       WHERE status = 'approved' AND from_date BETWEEN ? AND ? GROUP BY 1`,
      )
      .bind(start, end),
    db
      .prepare(
        `SELECT h.holiday_date AS d, h.applies_all AS a, group_concat(hl.location_id) AS locs
       FROM holidays h LEFT JOIN holiday_locations hl ON hl.holiday_id = h.id WHERE h.year = ? GROUP BY h.id`,
      )
      .bind(year),
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM leave_requests WHERE status = 'pending' AND from_date BETWEEN ? AND ?`,
      )
      .bind(start, end),
    db
      .prepare(
        `SELECT r.ran_at AS ranAt, e.full_name AS ranByName FROM job_runs r LEFT JOIN employees e ON e.id = r.ran_by
       WHERE r.job = 'year-end' AND r.period = ?`,
      )
      .bind(String(year)),
    db.prepare(
      `SELECT code, annual_credit AS annual, carry_forward_cap AS cap, max_balance AS max FROM leave_types WHERE code IN ('CL', 'PL')`,
    ),
  ]);

  const net = new Map<string, number>();
  for (const r of (bal?.results ?? []) as { id: number; t: string; net: number }[])
    net.set(`${r.id}|${r.t}`, r.net);
  const leaveTaken = new Map(((taken?.results ?? []) as { id: number; d: number }[]).map((r) => [r.id, r.d]));
  const holidays = (hols?.results ?? []) as { d: string; a: number; locs: string | null }[];
  const holidaysFor = (loc: number | null) =>
    new Set(
      holidays
        .filter((h) => h.a || (loc !== null && (h.locs?.split(',').map(Number) ?? []).includes(loc)))
        .map((h) => h.d),
    );
  const policy = new Map(
    (
      (cfg?.results ?? []) as {
        code: string;
        annual: number | null;
        cap: number | null;
        max: number | null;
      }[]
    ).map((p) => [p.code, p]),
  );

  const lines: YearEndLine[] = ((emps?.results ?? []) as Emp[]).map((e) => {
    const from = e.joinedOn > start ? e.joinedOn : start;
    const to = e.exitedOn && e.exitedOn < end ? e.exitedOn : end;
    const worked = Math.max(
      0,
      workingDays(from, to, e.weeklyOff.split(',').map(Number), holidaysFor(e.locationId)) -
        (leaveTaken.get(e.id) ?? 0),
    );
    const r = yearEnd({
      clClosing: net.get(`${e.id}|CL`) ?? 0,
      plClosing: net.get(`${e.id}|PL`) ?? 0,
      daysWorked: worked,
      onProbation: e.status === 'probation',
      clAnnual: policy.get('CL')?.annual ?? 12,
      plCarryCap: policy.get('PL')?.cap ?? 45,
      plMaxBalance: policy.get('PL')?.max ?? 45,
    });
    return {
      employeeId: e.id,
      fullName: e.fullName,
      onProbation: e.status === 'probation',
      clClosing: net.get(`${e.id}|CL`) ?? 0,
      plClosing: net.get(`${e.id}|PL`) ?? 0,
      daysWorked: worked,
      ...r,
    };
  });

  return {
    year,
    alreadyRun: (run?.results?.[0] as YearEndPreview['alreadyRun']) ?? null,
    pendingRequests: (pend?.results?.[0] as { n: number } | undefined)?.n ?? 0,
    lines,
  };
}

export async function run(env: Env, user: CurrentUser, year: number) {
  const p = await preview(env, year);
  if (p.alreadyRun) fail(409, `Year-end ${year} was already run on ${p.alreadyRun.ranAt}`);
  if (p.pendingRequests)
    fail(
      409,
      `${p.pendingRequests} leave request(s) in ${year} are still pending. Approve or reject them first.`,
    );

  const next = year + 1;
  const closeDate = `${year}-12-31`;
  const openDate = `${next}-01-01`;
  type Entry = { e: number; t: string; y: number; d: string; k: string; days: number; note: string };
  const entries: Entry[] = [];
  const add = (x: Entry) => x.days !== 0 && entries.push(x);
  for (const l of p.lines) {
    add({
      e: l.employeeId,
      t: 'CL',
      y: year,
      d: closeDate,
      k: 'lapse',
      days: l.clLapse,
      note: `Year-end ${year}: CL lapses`,
    });
    add({
      e: l.employeeId,
      t: 'CL',
      y: next,
      d: openDate,
      k: 'credit',
      days: l.clOpening,
      note: `Annual CL credit ${next}`,
    });
    add({
      e: l.employeeId,
      t: 'PL',
      y: year,
      d: closeDate,
      k: 'lapse',
      days: l.plLapse,
      note: `Year-end ${year}: PL above carry-forward cap`,
    });
    add({
      e: l.employeeId,
      t: 'PL',
      y: next,
      d: openDate,
      k: 'carry_forward',
      days: l.plCarry,
      note: `Carried forward from ${year}`,
    });
    add({
      e: l.employeeId,
      t: 'PL',
      y: next,
      d: openDate,
      k: 'credit',
      days: l.plCredit,
      note: `PL earned in ${year}: ${l.daysWorked} days worked`,
    });
  }
  const summary = { employees: p.lines.length, entries: entries.length };
  const db = env.DB;
  try {
    await db.batch([
      // First: claims the period. If someone else just ran it, this fails and the whole batch rolls back.
      db
        .prepare(`INSERT INTO job_runs (job, period, ran_by, summary) VALUES ('year-end', ?, ?, ?)`)
        .bind(String(year), user.id, JSON.stringify(summary)),
      db
        .prepare(
          `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note, created_by)
         SELECT json_extract(value, '$.e'), json_extract(value, '$.t'), json_extract(value, '$.y'), json_extract(value, '$.d'),
                json_extract(value, '$.k'), json_extract(value, '$.days'), json_extract(value, '$.note'), ?2
         FROM json_each(?1)`,
        )
        .bind(JSON.stringify(entries), user.id),
      db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('leave_year', ?)`).bind(String(next)),
      auditStmt(db, user.id, 'year-end.run', 'year', String(year), summary),
    ]);
  } catch (e) {
    if (String(e).includes('UNIQUE')) fail(409, `Year-end ${year} was already run`);
    throw e;
  }
  return summary;
}
