import { describe, expect, it } from 'vitest';
import { call, db, EMPLOYEE, HR } from './helpers';

const person = (over: object = {}) => ({
  id: 5001,
  email: 'test.person@invendis.com',
  fullName: 'Test Person',
  designation: 'Engineer',
  departmentId: 3,
  locationId: 2,
  gender: 'female',
  employmentStatus: 'probation',
  joinedOn: '2026-03-01',
  confirmedOn: null,
  exitedOn: null,
  managerId: 900,
  hodId: 902,
  weeklyOff: '0,6',
  roles: [],
  ...over,
});

describe('employees', () => {
  it('creates, refuses duplicates, detects reporting loops, and ends sessions on exit', async () => {
    expect((await call('/hr/employees', { as: HR, method: 'POST', json: person() })).status).toBe(201);
    const dup = await call('/hr/employees', { as: HR, method: 'POST', json: person() });
    expect([dup.status, dup.body.details[0].path]).toEqual([409, 'id']);
    const email = await call('/hr/employees', { as: HR, method: 'POST', json: person({ id: 5002 }) });
    expect([email.status, email.body.details[0].path]).toEqual([409, 'email']);

    // 900 reports to 902; making 902 report to 900 would loop
    const hod = await call('/hr/employees/902', { as: HR });
    const loop = await call('/hr/employees/902', {
      as: HR,
      method: 'PUT',
      json: { ...hod.body, managerId: 900, hasPassword: undefined },
    });
    expect(loop.body.details[0]).toEqual({ path: 'managerId', message: 'Creates a reporting loop' });

    await db()
      .prepare(
        `INSERT INTO sessions (id, employee_id, expires_at) VALUES ('x', 5001, datetime('now', '+1 hour'))`,
      )
      .run();
    const exit = await call('/hr/employees/5001', {
      as: HR,
      method: 'PUT',
      json: person({ employmentStatus: 'exited', exitedOn: '2026-11-30' }),
    });
    expect(exit.status).toBe(200);
    expect(await db().prepare(`SELECT 1 FROM sessions WHERE employee_id = 5001`).first()).toBeNull();
  });

  it('credits pro-rata CL once when a probationer is confirmed', async () => {
    const year = new Date().getFullYear();
    await call('/hr/employees', {
      as: HR,
      method: 'POST',
      json: person({ id: 5010, email: 'p5010@invendis.com', joinedOn: `${year}-01-05` }),
    });
    const confirm = person({
      id: 5010,
      email: 'p5010@invendis.com',
      joinedOn: `${year}-01-05`,
      employmentStatus: 'permanent',
      confirmedOn: `${year}-07-10`,
    });
    const r = await call('/hr/employees/5010', { as: HR, method: 'PUT', json: confirm });
    expect(r.body).toEqual({ clCredited: 6 }); // Jul..Dec of 12/year
    const again = await call('/hr/employees/5010', { as: HR, method: 'PUT', json: confirm });
    expect(again.body).toEqual({ clCredited: 0 });
  });

  it('only admins change roles; HR can still edit people who have one', async () => {
    await db().batch([
      db().prepare(
        `INSERT INTO employees (id, email, full_name, joined_on) VALUES (5020, 'hr2@invendis.com', 'HR Two', '2026-01-01')`,
      ),
      db().prepare(`INSERT INTO employee_roles VALUES (5020, 'hr')`),
    ]);
    const hod = (await call('/hr/employees/902', { as: HR })).body;
    const asHr2 = (json: object) =>
      call('/hr/employees/902', { as: 'hr2@invendis.com', method: 'PUT', json });
    expect((await asHr2({ ...hod, hasPassword: undefined, designation: 'HOD' })).status).toBe(200);
    expect((await asHr2({ ...hod, hasPassword: undefined, roles: [] })).status).toBe(403);
  });
});

describe('ledger and holidays', () => {
  it('blocks deductions below zero unless the leave type allows it', async () => {
    const base = { employeeId: 901, year: 2026, entryType: 'adjustment', note: 'test' };
    const r = await call('/hr/ledger', {
      as: HR,
      method: 'POST',
      json: { ...base, leaveType: 'ML', days: -50 },
    });
    expect([r.status, r.body.details[0].path]).toEqual([400, 'days']);
    expect(
      (await call('/hr/ledger', { as: HR, method: 'POST', json: { ...base, leaveType: 'ML', days: 0.3 } }))
        .status,
    ).toBe(400);
    expect(
      (await call('/hr/ledger', { as: HR, method: 'POST', json: { ...base, leaveType: 'ML', days: 1 } }))
        .status,
    ).toBe(201);
  });

  it('creates a location holiday atomically and refuses duplicates', async () => {
    const h = { date: '2026-12-24', name: 'Test Eve', locationIds: [2, 3] };
    expect((await call('/hr/holidays', { as: HR, method: 'POST', json: h })).status).toBe(201);
    expect((await call('/hr/holidays', { as: HR, method: 'POST', json: h })).status).toBe(409);
    const list = await call<{ name: string; locationIds: number[] }[]>('/hr/holidays?year=2026', { as: HR });
    expect(list.body.find((x) => x.name === 'Test Eve')!.locationIds.sort()).toEqual([2, 3]);
    // employee at location 2 sees it, applies to them
    const mine = await call<{ name: string; appliesToMe: boolean }[]>('/holidays?year=2026', {
      as: EMPLOYEE,
    });
    expect(mine.body.find((x) => x.name === 'Test Eve')!.appliesToMe).toBe(true);
  });
});

describe('imports', () => {
  const rows = [
    {
      id: '6001',
      fullName: 'Lead',
      email: 'lead6001@invendis.com',
      department: 'Software',
      employmentStatus: 'Permanent',
      joinedOn: '01-01-2025',
      managerId: '902',
    },
    {
      id: '6002',
      fullName: 'Report',
      email: 'r6002@invendis.com',
      employmentStatus: 'probation',
      joinedOn: '15-Nov-2026',
      managerId: '6001',
      weeklyOff: 'Sun',
    },
  ];

  it('dry-runs, then writes everything in one go (manager defined in the same file)', async () => {
    const dry = await call('/hr/import/employees', { as: HR, method: 'POST', json: { rows, dryRun: true } });
    expect(dry.body).toMatchObject({ dryRun: true, created: 2, updated: 0, errors: [] });
    expect(await db().prepare(`SELECT 1 FROM employees WHERE id = 6001`).first()).toBeNull();

    const go = await call('/hr/import/employees', { as: HR, method: 'POST', json: { rows, dryRun: false } });
    expect(go.body).toMatchObject({ created: 2, errors: [] });
    const r = await db()
      .prepare(`SELECT manager_id AS m, joined_on AS j, weekly_off AS w FROM employees WHERE id = 6002`)
      .first();
    expect(r).toEqual({ m: 6001, j: '2026-11-15', w: '0' });
  });

  it('writes nothing when any row is wrong, and says which row', async () => {
    const bad = [
      { ...rows[0]!, id: '6101', email: 'a6101@invendis.com' },
      { ...rows[1]!, id: '6102', email: 'b6102@invendis.com', department: 'Mars' },
    ];
    const r = await call('/hr/import/employees', {
      as: HR,
      method: 'POST',
      json: { rows: bad, dryRun: false },
    });
    expect(r.body.errors).toEqual([expect.objectContaining({ row: 3, column: 'Department' })]);
    expect(await db().prepare(`SELECT 1 FROM employees WHERE id = 6101`).first()).toBeNull();
  });

  it('refuses a second opening balance for the same employee, type and year', async () => {
    const b = { rows: [{ id: '751', leaveType: 'PL', days: '4' }], dryRun: false, year: 2030 };
    expect((await call('/hr/import/balances', { as: HR, method: 'POST', json: b })).body.created).toBe(1);
    const again = await call('/hr/import/balances', { as: HR, method: 'POST', json: b });
    expect(again.body.errors[0].message).toMatch(/Already has a PL opening balance for 2030/);
  });
});

describe('year-end', () => {
  it('previews, needs confirmation, runs once', async () => {
    const year = 2031; // a clean year: no pending requests, nothing run
    await db()
      .prepare(
        `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days) VALUES (900, 'PL', ?, ?, 'opening', 50)`,
      )
      .bind(year, `${year}-01-01`)
      .run();
    const p = await call(`/admin/year-end?year=${year}`, { as: HR });
    const m = p.body.lines.find((l: { employeeId: number }) => l.employeeId === 900);
    expect(m).toMatchObject({ plClosing: 50, plCarry: 45, plLapse: -5 });

    expect(
      (await call('/admin/year-end', { as: HR, method: 'POST', json: { year, confirm: 'yes' } })).status,
    ).toBe(400);
    expect(
      (await call('/admin/year-end', { as: HR, method: 'POST', json: { year, confirm: String(year) } }))
        .status,
    ).toBe(200);
    expect(
      (await call('/admin/year-end', { as: HR, method: 'POST', json: { year, confirm: String(year) } }))
        .status,
    ).toBe(409);
    const carry = await db()
      .prepare(
        `SELECT days FROM leave_ledger WHERE employee_id = 900 AND year = ? AND entry_type = 'carry_forward'`,
      )
      .bind(year + 1)
      .first();
    expect(carry).toEqual({ days: 45 });
  });
});
