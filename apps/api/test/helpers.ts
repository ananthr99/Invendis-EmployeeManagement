import { env } from 'cloudflare:test';
import app from '../src/index';

export const EMPLOYEE = 'ananth.r@invendis.com'; // 751, reports to 900, HOD 902
export const MANAGER = 'manager.demo@invendis.com'; // 900
export const HOD = 'hod.demo@invendis.com'; // 902, management
export const HR = 'hr.demo@invendis.com'; // 901, hr + admin

/** Calls the API in-process with real bindings. `as` = local dev user header. */
export async function call<T = any>(
  path: string,
  {
    as,
    method = 'GET',
    json,
    headers = {},
  }: { as?: string; method?: string; json?: unknown; headers?: Record<string, string> } = {},
) {
  const h: Record<string, string> = { ...headers };
  if (as) h['x-dev-user'] = as;
  if (json !== undefined) h['content-type'] = 'application/json';
  const res = await app.request(
    `/api${path}`,
    { method, headers: h, body: json === undefined ? undefined : JSON.stringify(json) },
    env,
  );
  const body = res.headers.get('content-type')?.includes('json') ? ((await res.json()) as T) : (null as T);
  return { status: res.status, body, res };
}

export const db = () => env.DB;

/**
 * A working day at least `days` days from today (IST): skips weekends and holidays in the DB, so tests
 * keep working whatever the date (the seed is fixed to 2026). Increase `days` per test to avoid overlaps.
 */
export async function workday(days: number): Promise<string> {
  const d = new Date(Date.now() + 330 * 60_000 + days * 86_400_000);
  for (;;) {
    const iso = d.toISOString().slice(0, 10);
    const holiday = await env.DB.prepare(`SELECT 1 FROM holidays WHERE holiday_date = ?`).bind(iso).first();
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !holiday) return iso;
    d.setUTCDate(d.getUTCDate() + 1);
  }
}

/** Gives an employee a balance for the year of `date` (tests don't rely on the 2026 seed balances). */
export const credit = (employeeId: number, type: string, date: string, days: number) =>
  env.DB.prepare(
    `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note) VALUES (?, ?, ?, ?, 'credit', ?, 'test')`,
  )
    .bind(employeeId, type, Number(date.slice(0, 4)), date, days)
    .run();

export const balance = async (as: string, type: string, year: number) => {
  const r = await call<{ leaveType: string; available: number; used: number; pending: number }[]>(
    `/leave/balances?year=${year}`,
    { as },
  );
  return r.body.find((b) => b.leaveType === type);
};
