// Bulk imports from spreadsheets. The browser parses the file and sends rows as strings; here every row is
// validated against the database and the rest of the file. Nothing is written if any row has an error.
// Writes use json_each(?) so a whole file is a handful of statements (D1 free plan: 50 queries per request).

import {
  employeeUpsertSchema,
  IMPORT_COLUMNS,
  MAX_IMPORT_ROWS,
  normalizeDate,
  parseWeeklyOff,
  weeklyOffNames,
  type EmployeeUpsert,
  type ImportKind,
  type ImportResult,
  type ImportRowError,
} from '@portal/shared';
import type { CurrentUser, Env } from '../env';
import { fail, istToday } from '../lib/http';
import { auditStmt } from '../repos/outbox';

type Row = Record<string, string>;
const header = (kind: ImportKind, key: string) =>
  IMPORT_COLUMNS[kind].find((c) => c.key === key)?.header ?? key;

class Collector {
  errors: ImportRowError[] = [];
  constructor(private kind: ImportKind) {}
  add(i: number, key: string | undefined, message: string) {
    this.errors.push({ row: i + 2, column: key ? header(this.kind, key) : undefined, message });
  }
}

/** Case-insensitive name → id lookup that remembers the real names for error hints. */
const byName = (rows: { id: number; name: string }[]) =>
  Object.assign(new Map(rows.map((r) => [r.name.toLowerCase(), r.id])), {
    names: rows.map((r) => r.name).join(', '),
  });
const result = (
  dryRun: boolean,
  total: number,
  c: Partial<ImportResult>,
  errors: ImportRowError[],
): ImportResult => ({
  dryRun,
  total,
  created: 0,
  updated: 0,
  unchanged: 0,
  ...c,
  errors: errors.slice(0, 200), // enough to fix a file; keeps the response small
});

function checkSize(rows: Row[]) {
  if (rows.length === 0) fail(400, 'The file has no data rows');
  if (rows.length > MAX_IMPORT_ROWS) fail(400, `Import at most ${MAX_IMPORT_ROWS} rows at a time`);
}

// ---------------------------------------------------------------- employees

const GENDER: Record<string, EmployeeUpsert['gender']> = {
  male: 'male',
  m: 'male',
  female: 'female',
  f: 'female',
  other: 'other',
};
const STATUS: Record<string, EmployeeUpsert['employmentStatus']> = {
  probation: 'probation',
  probationer: 'probation',
  permanent: 'permanent',
  confirmed: 'permanent',
  exited: 'exited',
  resigned: 'exited',
  relieved: 'exited',
};

export async function importEmployees(env: Env, user: CurrentUser, rows: Row[], dryRun: boolean) {
  checkSize(rows);
  const db = env.DB;
  const [emps, depts, locs] = await db.batch([
    db.prepare(`SELECT id, email, employment_status AS status, manager_id AS managerId FROM employees`),
    db.prepare(`SELECT id, name FROM departments`),
    db.prepare(`SELECT id, name FROM locations`),
  ]);
  const existing = new Map(
    ((emps?.results ?? []) as { id: number; email: string; status: string; managerId: number | null }[]).map(
      (e) => [e.id, e],
    ),
  );
  const emailOwner = new Map([...existing.values()].map((e) => [e.email.toLowerCase(), e.id]));
  const deptId = byName((depts?.results ?? []) as { id: number; name: string }[]);
  const locId = byName((locs?.results ?? []) as { id: number; name: string }[]);
  const c = new Collector('employees');

  const parsed: (EmployeeUpsert | null)[] = rows.map((r, i) => {
    const num = (k: string) => {
      if (!r[k]) return null;
      const n = Number(r[k]);
      if (!Number.isInteger(n) || n <= 0)
        return (c.add(i, k, `"${r[k]}" is not an employee code`), undefined);
      return n;
    };
    const date = (k: string) => {
      if (!r[k]) return null;
      const d = normalizeDate(r[k]);
      if (!d) c.add(i, k, `"${r[k]}" is not a date (use YYYY-MM-DD or DD-MM-YYYY)`);
      return d;
    };
    const lookup = (k: 'department' | 'location', map: ReturnType<typeof byName>) => {
      if (!r[k]) return null;
      const id = map.get(r[k]!.toLowerCase());
      if (id === undefined) c.add(i, k, `Unknown ${k} "${r[k]}". Known: ${map.names}`);
      return id ?? null;
    };
    const gender = r.gender ? GENDER[r.gender.toLowerCase()] : null;
    if (gender === undefined) c.add(i, 'gender', `"${r.gender}" is not Male, Female or Other`);
    const status = STATUS[(r.employmentStatus ?? '').toLowerCase()];
    if (!status)
      c.add(i, 'employmentStatus', `"${r.employmentStatus ?? ''}" is not Probation, Permanent or Exited`);
    const weeklyOff = parseWeeklyOff(r.weeklyOff ?? '');
    if (!weeklyOff) c.add(i, 'weeklyOff', `"${r.weeklyOff}" is not a list of days`);

    const before = c.errors.length;
    const candidate = {
      id: num('id') ?? undefined,
      email: r.email ?? '',
      fullName: r.fullName ?? '',
      designation: r.designation || null,
      departmentId: lookup('department', deptId),
      locationId: lookup('location', locId),
      gender: gender ?? null,
      employmentStatus: status ?? 'probation',
      joinedOn: date('joinedOn') ?? '',
      confirmedOn: date('confirmedOn'),
      exitedOn: date('exitedOn'),
      managerId: num('managerId') ?? null,
      hodId: num('hodId') ?? null,
      weeklyOff: weeklyOff ?? '0,6',
      roles: [],
    };
    const v = employeeUpsertSchema.safeParse(candidate);
    if (!v.success)
      for (const issue of v.error.issues) {
        const key = String(issue.path[0] ?? '');
        // Don't repeat a problem we already reported more precisely above.
        if (!c.errors.slice(before).some((e) => e.column === header('employees', key)))
          c.add(i, key, issue.message);
      }
    return v.success && c.errors.length === before ? v.data : null;
  });

  // Duplicates inside the file, and emails owned by someone else.
  const seenId = new Map<number, number>();
  const seenEmail = new Map<string, number>();
  parsed.forEach((e, i) => {
    if (!e) return;
    if (seenId.has(e.id)) c.add(i, 'id', `Code ${e.id} also appears on row ${seenId.get(e.id)! + 2}`);
    else seenId.set(e.id, i);
    if (seenEmail.has(e.email)) c.add(i, 'email', `Email also appears on row ${seenEmail.get(e.email)! + 2}`);
    else seenEmail.set(e.email, i);
    const owner = emailOwner.get(e.email);
    if (owner !== undefined && owner !== e.id)
      c.add(i, 'email', `${e.email} already belongs to employee ${owner}`);
  });

  // Manager / HOD must be active after the import (existing or in this file), and reporting must not loop.
  const ok = parsed.filter((e): e is EmployeeUpsert => !!e);
  const statusAfter = new Map<number, string>([...existing].map(([id, e]) => [id, e.status]));
  const managerAfter = new Map<number, number | null>([...existing].map(([id, e]) => [id, e.managerId]));
  for (const e of ok) {
    statusAfter.set(e.id, e.employmentStatus);
    managerAfter.set(e.id, e.managerId);
  }
  parsed.forEach((e, i) => {
    if (!e) return;
    for (const k of ['managerId', 'hodId'] as const) {
      const ref = e[k];
      if (ref === null) continue;
      const st = statusAfter.get(ref);
      if (!st) c.add(i, k, `No employee with code ${ref}`);
      else if (st === 'exited') c.add(i, k, `Employee ${ref} has exited`);
    }
    let cur = e.managerId;
    for (let steps = 0; cur !== null && cur !== undefined && steps < 100; steps++) {
      if (cur === e.id) {
        c.add(i, 'managerId', 'Reporting chain loops back to this employee');
        break;
      }
      cur = managerAfter.get(cur) ?? null;
    }
  });

  const created = ok.filter((e) => !existing.has(e.id)).length;
  const counts = { created, updated: ok.length - created };
  if (c.errors.length || dryRun) return result(dryRun, rows.length, c.errors.length ? {} : counts, c.errors);

  const json = JSON.stringify(ok);
  const exited = JSON.stringify(ok.filter((e) => e.employmentStatus === 'exited').map((e) => e.id));
  const f = (k: string) => `json_extract(j.value, '$.${k}')`;
  await db.batch([
    // 1. Create/update everyone, without reporting lines (a manager may be a new row in the same file).
    db
      .prepare(
        `INSERT INTO employees (id, email, full_name, designation, department_id, location_id, gender, employment_status,
           joined_on, confirmed_on, exited_on, weekly_off)
         SELECT ${['id', 'email', 'fullName', 'designation', 'departmentId', 'locationId', 'gender', 'employmentStatus', 'joinedOn', 'confirmedOn', 'exitedOn', 'weeklyOff'].map(f).join(', ')}
         FROM json_each(?) j WHERE true
         ON CONFLICT (id) DO UPDATE SET email = excluded.email, full_name = excluded.full_name,
           designation = excluded.designation, department_id = excluded.department_id, location_id = excluded.location_id,
           gender = excluded.gender, employment_status = excluded.employment_status, joined_on = excluded.joined_on,
           confirmed_on = excluded.confirmed_on, exited_on = excluded.exited_on, weekly_off = excluded.weekly_off,
           updated_at = datetime('now')`,
      )
      .bind(json),
    // 2. Then reporting lines, now that every referenced employee exists.
    db
      .prepare(
        `UPDATE employees SET
           manager_id = (SELECT ${f('managerId')} FROM json_each(?1) j WHERE ${f('id')} = employees.id),
           hod_id = (SELECT ${f('hodId')} FROM json_each(?1) j WHERE ${f('id')} = employees.id)
         WHERE id IN (SELECT ${f('id')} FROM json_each(?1) j)`,
      )
      .bind(json),
    db.prepare(`DELETE FROM sessions WHERE employee_id IN (SELECT value FROM json_each(?))`).bind(exited),
    auditStmt(db, user.id, 'import.employees', 'employee', 'bulk', counts),
  ]);
  return result(false, rows.length, counts, []);
}

// ---------------------------------------------------------------- holidays

export async function importHolidays(env: Env, user: CurrentUser, rows: Row[], dryRun: boolean) {
  checkSize(rows);
  const db = env.DB;
  const [locs, hols] = await db.batch([
    db.prepare(`SELECT id, name FROM locations`),
    db.prepare(`SELECT holiday_date AS date, lower(name) AS name FROM holidays`),
  ]);
  const locId = byName((locs?.results ?? []) as { id: number; name: string }[]);
  const existing = new Set(
    ((hols?.results ?? []) as { date: string; name: string }[]).map((h) => `${h.date}|${h.name}`),
  );
  const c = new Collector('holidays');
  const seen = new Map<string, number>();
  const fresh: { date: string; name: string; year: number; locationIds: number[] }[] = [];
  let unchanged = 0;

  rows.forEach((r, i) => {
    const before = c.errors.length;
    const date = normalizeDate(r.date);
    if (!date) c.add(i, 'date', `"${r.date ?? ''}" is not a date`);
    const name = (r.name ?? '').trim();
    if (name.length < 2 || name.length > 80) c.add(i, 'name', 'Enter the holiday name (2–80 characters)');
    const locationIds: number[] = [];
    for (const l of (r.locations ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)) {
      const id = locId.get(l.toLowerCase());
      if (id === undefined) c.add(i, 'locations', `Unknown location "${l}". Known: ${locId.names}`);
      else locationIds.push(id);
    }
    if (c.errors.length > before || !date) return;
    const key = `${date}|${name.toLowerCase()}`;
    if (seen.has(key)) return c.add(i, 'name', `Same holiday as row ${seen.get(key)! + 2}`);
    seen.set(key, i);
    if (existing.has(key)) return void unchanged++; // already in the calendar: skip quietly
    fresh.push({ date, name, year: Number(date.slice(0, 4)), locationIds: [...new Set(locationIds)] });
  });

  const counts = { created: fresh.length, unchanged };
  if (c.errors.length || dryRun || fresh.length === 0)
    return result(dryRun, rows.length, c.errors.length ? {} : counts, c.errors);

  const pairs = fresh.flatMap((h) => h.locationIds.map((l) => ({ date: h.date, name: h.name, l })));
  await db.batch([
    db
      .prepare(
        `INSERT INTO holidays (holiday_date, year, name, applies_all)
         SELECT json_extract(value, '$.date'), json_extract(value, '$.year'), json_extract(value, '$.name'),
                json_array_length(json_extract(value, '$.locationIds')) = 0
         FROM json_each(?)`,
      )
      .bind(JSON.stringify(fresh)),
    db
      .prepare(
        `INSERT INTO holiday_locations (holiday_id, location_id)
         SELECT h.id, json_extract(j.value, '$.l') FROM json_each(?) j
         JOIN holidays h ON h.holiday_date = json_extract(j.value, '$.date') AND h.name = json_extract(j.value, '$.name')`,
      )
      .bind(JSON.stringify(pairs)),
    auditStmt(db, user.id, 'import.holidays', 'holiday', 'bulk', counts),
  ]);
  return result(false, rows.length, counts, []);
}

// ---------------------------------------------------------------- opening balances

export async function importBalances(
  env: Env,
  user: CurrentUser,
  rows: Row[],
  year: number,
  dryRun: boolean,
) {
  checkSize(rows);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) fail(400, 'Pick a valid year');
  const db = env.DB;
  const [emps, types, openings] = await db.batch([
    db.prepare(`SELECT id, gender, employment_status AS status FROM employees`),
    db.prepare(`SELECT code, name, gender_only AS genderOnly FROM leave_types WHERE active = 1`),
    db
      .prepare(
        `SELECT employee_id || '|' || leave_type AS k FROM leave_ledger WHERE entry_type = 'opening' AND year = ?`,
      )
      .bind(year),
  ]);
  const employees = new Map(
    ((emps?.results ?? []) as { id: number; gender: string | null; status: string }[]).map((e) => [e.id, e]),
  );
  const typeList = (types?.results ?? []) as { code: string; name: string; genderOnly: string | null }[];
  const typeOf = (v: string) =>
    typeList.find(
      (t) => t.code.toLowerCase() === v.toLowerCase() || t.name.toLowerCase() === v.toLowerCase(),
    );
  const hasOpening = new Set(((openings?.results ?? []) as { k: string }[]).map((o) => o.k));
  const c = new Collector('balances');
  const seen = new Map<string, number>();
  const entries: { employeeId: number; leaveType: string; days: number; note: string }[] = [];
  let unchanged = 0;

  rows.forEach((r, i) => {
    const before = c.errors.length;
    const id = Number(r.id);
    const emp = employees.get(id);
    if (!emp) c.add(i, 'id', `No employee with code "${r.id ?? ''}"`);
    else if (emp.status === 'exited') c.add(i, 'id', `Employee ${id} has exited`);
    const t = typeOf(r.leaveType ?? '');
    if (!t)
      c.add(
        i,
        'leaveType',
        `Unknown leave type "${r.leaveType ?? ''}". Use ${typeList.map((x) => x.code).join(', ')}`,
      );
    else if (emp && t.genderOnly && t.genderOnly !== emp.gender)
      c.add(i, 'leaveType', `${t.name} applies only to ${t.genderOnly} employees`);
    const days = Number(r.days);
    if (r.days === '' || !Number.isFinite(days) || !Number.isInteger(days * 2) || Math.abs(days) > 366)
      c.add(i, 'days', `"${r.days ?? ''}" is not a number of days (whole or half, e.g. 6.5)`);
    if (c.errors.length > before || !t) return;
    const key = `${id}|${t.code}`;
    if (seen.has(key))
      return c.add(i, 'leaveType', `Same employee and leave type as row ${seen.get(key)! + 2}`);
    seen.set(key, i);
    if (hasOpening.has(key))
      return c.add(
        i,
        'leaveType',
        `Already has a ${t.code} opening balance for ${year}. Use an adjustment instead.`,
      );
    if (days === 0) return void unchanged++;
    entries.push({
      employeeId: id,
      leaveType: t.code,
      days,
      note: r.note?.trim() || 'Opening balance (import)',
    });
  });

  const counts = { created: entries.length, unchanged };
  if (c.errors.length || dryRun || entries.length === 0)
    return result(dryRun, rows.length, c.errors.length ? {} : counts, c.errors);

  await db.batch([
    db
      .prepare(
        `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note, created_by)
         SELECT json_extract(value, '$.employeeId'), json_extract(value, '$.leaveType'), ?2, ?3, 'opening',
                json_extract(value, '$.days'), json_extract(value, '$.note'), ?4
         FROM json_each(?1)`,
      )
      .bind(JSON.stringify(entries), year, istToday(), user.id),
    auditStmt(db, user.id, 'import.balances', 'ledger', String(year), counts),
  ]);
  return result(false, rows.length, counts, []);
}

// ---------------------------------------------------------------- export

/** Employees in the import template's columns, so an exported file can be edited and re-imported. */
export async function exportEmployees(env: Env, includeExited: boolean) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.full_name AS fullName, e.email, e.designation, d.name AS department, l.name AS location, e.gender,
            e.employment_status AS employmentStatus, e.joined_on AS joinedOn, e.confirmed_on AS confirmedOn,
            e.exited_on AS exitedOn, e.manager_id AS managerId, e.hod_id AS hodId, e.weekly_off AS weeklyOff
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN locations l ON l.id = e.location_id
     WHERE ? = 1 OR e.employment_status <> 'exited'
     ORDER BY e.id`,
  )
    .bind(includeExited ? 1 : 0)
    .all<Record<string, string | number | null>>();
  const cap = (v: unknown) => (typeof v === 'string' && v ? v[0]!.toUpperCase() + v.slice(1) : (v ?? ''));
  return results.map((r) =>
    Object.fromEntries(
      IMPORT_COLUMNS.employees.map((c) => {
        const v = r[c.key];
        if (c.key === 'weeklyOff') return [c.header, weeklyOffNames(String(v ?? '0,6'))];
        if (c.key === 'gender' || c.key === 'employmentStatus') return [c.header, cap(v)];
        return [c.header, v ?? ''];
      }),
    ),
  );
}
