import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { can, employeeUpsertSchema, holidaySchema } from '@portal/shared';
import type { AppEnv } from '../env';
import { fail } from '../lib/http';
import { permit } from '../middleware/auth';
import * as employees from '../repos/employees';
import * as holidays from '../repos/holidays';
import { auditStmt } from '../repos/outbox';
import { passwordHashOf } from '../repos/auth';
import { sendPasswordLink } from '../services/authService';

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
  .put('/employees/:id', permit('employees:write'), validate('json', employeeUpsertSchema), async (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    if (body.id !== Number(c.req.param('id'))) fail(400, 'ID mismatch');
    if (body.managerId === body.id || body.hodId === body.id)
      fail(400, 'An employee cannot report to themselves');
    if (body.roles.length && !can(user.roles, 'roles:assign'))
      fail(403, 'Only admins can assign HR, Admin or Management roles');
    await c.env.DB.batch([
      ...employees.upsertStmts(c.env.DB, body),
      auditStmt(c.env.DB, user.id, 'employee.saved', 'employee', body.id, body),
    ]);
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
  .post('/holidays', permit('holidays:write'), validate('json', holidaySchema), async (c) => {
    const id = await holidays.create(c.env.DB, c.req.valid('json'));
    await auditStmt(c.env.DB, c.get('user').id, 'holiday.created', 'holiday', id, c.req.valid('json')).run();
    return c.json({ id }, 201);
  })
  .delete('/holidays/:id', permit('holidays:write'), async (c) => {
    const id = Number(c.req.param('id'));
    await c.env.DB.batch([
      holidays.removeStmt(c.env.DB, id),
      auditStmt(c.env.DB, c.get('user').id, 'holiday.deleted', 'holiday', id),
    ]);
    return c.json({ ok: true });
  });
