import { Hono } from 'hono';
import { validate } from '../lib/validate';
import {
  employeeUpsertSchema,
  holidaySchema,
  importRequestSchema,
  ledgerEntrySchema,
  type EmployeeLedger,
} from '@portal/shared';
import type { AppEnv } from '../env';
import { fail, istToday } from '../lib/http';
import { permit } from '../middleware/auth';
import * as employees from '../repos/employees';
import * as holidays from '../repos/holidays';
import * as leave from '../repos/leave';
import * as ledger from '../repos/ledger';
import { auditStmt } from '../repos/outbox';
import { passwordHashOf } from '../repos/auth';
import { sendPasswordLink } from '../services/authService';
import * as employeeService from '../services/employeeService';
import * as imports from '../services/importService';

export const hrRoutes = new Hono<AppEnv>()
  .get('/lookups', permit('employees:read'), async (c) => c.json(await employees.lookups(c.env.DB)))
  .get('/employees', permit('employees:read'), async (c) =>
    c.json(
      await employees.list(c.env.DB, {
        search: c.req.query('search') || undefined,
        departmentId: c.req.query('departmentId') ? Number(c.req.query('departmentId')) : undefined,
        includeExited: c.req.query('includeExited') === 'true',
      }),
    ),
  )
  .get('/employees/:id', permit('employees:read'), async (c) => {
    const e = await employees.detail(c.env.DB, Number(c.req.param('id')));
    if (!e) fail(404, 'Employee not found');
    return c.json(e!);
  })
  .post('/employees', permit('employees:write'), validate('json', employeeUpsertSchema), async (c) => {
    await employeeService.save(c.env, c.get('user'), c.req.valid('json'), 'create');
    return c.json({ ok: true }, 201);
  })
  .put('/employees/:id', permit('employees:write'), validate('json', employeeUpsertSchema), async (c) => {
    const body = c.req.valid('json');
    if (body.id !== Number(c.req.param('id'))) fail(400, 'The employee code cannot be changed');
    await employeeService.save(c.env, c.get('user'), body, 'update');
    return c.json({ ok: true });
  })
  .post('/employees/:id/password-link', permit('employees:write'), async (c) => {
    const id = Number(c.req.param('id'));
    const emp = await employees.profile(c.env.DB, id);
    if (!emp || emp.employmentStatus === 'exited') fail(404, 'Employee not found');
    const hasPassword = (await passwordHashOf(c.env.DB, id)) !== null;
    const devLink = await sendPasswordLink(
      c.env,
      { employeeId: id, email: emp!.email, fullName: emp!.fullName, hasPassword },
      c.get('user').id,
    );
    return c.json({ message: `Password link emailed to ${emp!.email}.`, devLink });
  })
  .get('/balances', permit('ledger:adjust'), async (c) => {
    const year = Number(c.req.query('year') ?? istToday().slice(0, 4));
    return c.json(await ledger.balanceTable(c.env.DB, year, c.req.query('search')?.trim() || undefined));
  })
  .get('/balances/:employeeId', permit('ledger:adjust'), async (c) => {
    const id = Number(c.req.param('employeeId'));
    const year = Number(c.req.query('year') ?? istToday().slice(0, 4));
    const emp = await employees.detail(c.env.DB, id);
    if (!emp) fail(404, 'Employee not found');
    const [balances, entries] = await Promise.all([
      leave.balances(c.env.DB, id, year),
      ledger.entries(c.env.DB, id, year),
    ]);
    return c.json<EmployeeLedger>({
      employeeId: id,
      fullName: emp!.fullName,
      gender: emp!.gender,
      balances,
      entries,
    });
  })
  .post('/ledger', permit('ledger:adjust'), validate('json', ledgerEntrySchema), async (c) => {
    const e = c.req.valid('json');
    const db = c.env.DB;
    const emp = await employees.detail(db, e.employeeId);
    if (!emp || emp.employmentStatus === 'exited') fail(404, 'Employee not found');
    const policy = await leave.policy(db, e.leaveType);
    if (!policy) fail(400, 'Unknown leave type', [{ path: 'leaveType', message: 'Unknown leave type' }]);
    if (policy!.genderOnly && policy!.genderOnly !== emp!.gender)
      fail(400, `${policy!.name} applies only to ${policy!.genderOnly} employees`, [
        { path: 'leaveType', message: 'Not applicable to this employee' },
      ]);
    if (e.days < 0 && !policy!.allowNegative) {
      const available = await leave.available(db, e.employeeId, e.leaveType, e.year);
      if (available + e.days < 0)
        fail(400, `That would leave ${available + e.days} days. ${policy!.name} can't go below zero.`, [
          { path: 'days', message: `Available is ${available}` },
        ]);
    }
    await db.batch([
      ledger.insertStmt(db, e, istToday(), c.get('user').id),
      auditStmt(db, c.get('user').id, `ledger.${e.entryType}`, 'employee', e.employeeId, e),
    ]);
    return c.json({ ok: true }, 201);
  })
  // Spreadsheet imports. dryRun (default) validates and reports; nothing is written if any row has an error.
  .get('/export/employees', permit('employees:read'), async (c) =>
    c.json(await imports.exportEmployees(c.env, c.req.query('includeExited') === 'true')),
  )
  .post('/import/employees', permit('employees:write'), validate('json', importRequestSchema), async (c) => {
    const { rows, dryRun } = c.req.valid('json');
    return c.json(await imports.importEmployees(c.env, c.get('user'), rows, dryRun));
  })
  .post('/import/holidays', permit('holidays:write'), validate('json', importRequestSchema), async (c) => {
    const { rows, dryRun } = c.req.valid('json');
    return c.json(await imports.importHolidays(c.env, c.get('user'), rows, dryRun));
  })
  .post('/import/balances', permit('ledger:adjust'), validate('json', importRequestSchema), async (c) => {
    const { rows, dryRun, year } = c.req.valid('json');
    return c.json(
      await imports.importBalances(
        c.env,
        c.get('user'),
        rows,
        year ?? Number(istToday().slice(0, 4)),
        dryRun,
      ),
    );
  })
  .get('/holidays', permit('holidays:write'), async (c) => {
    const year = Number(c.req.query('year') ?? istToday().slice(0, 4));
    return c.json(await holidays.forAdmin(c.env.DB, year));
  })
  .post('/holidays', permit('holidays:write'), validate('json', holidaySchema), async (c) => {
    const h = c.req.valid('json');
    if (await holidays.duplicateOf(c.env.DB, h, null)) fail(409, `${h.name} is already on ${h.date}`);
    await c.env.DB.batch([
      ...holidays.createStmts(c.env.DB, h),
      auditStmt(c.env.DB, c.get('user').id, 'holiday.created', 'holiday', h.date, h),
    ]);
    return c.json({ ok: true }, 201);
  })
  .put('/holidays/:id', permit('holidays:write'), validate('json', holidaySchema), async (c) => {
    const id = Number(c.req.param('id'));
    const h = c.req.valid('json');
    if (!(await holidays.exists(c.env.DB, id))) fail(404, 'Holiday not found');
    if (await holidays.duplicateOf(c.env.DB, h, id)) fail(409, `${h.name} is already on ${h.date}`);
    await c.env.DB.batch([
      ...holidays.updateStmts(c.env.DB, id, h),
      auditStmt(c.env.DB, c.get('user').id, 'holiday.updated', 'holiday', id, h),
    ]);
    return c.json({ ok: true });
  })
  .delete('/holidays/:id', permit('holidays:write'), async (c) => {
    const id = Number(c.req.param('id'));
    await c.env.DB.batch([
      holidays.removeStmt(c.env.DB, id),
      auditStmt(c.env.DB, c.get('user').id, 'holiday.deleted', 'holiday', id),
    ]);
    return c.json({ ok: true });
  });
