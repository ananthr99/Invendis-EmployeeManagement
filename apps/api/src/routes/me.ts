import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { navFor, profileUpdateSchema, type Me } from '@portal/shared';
import type { AppEnv } from '../env';
import * as employees from '../repos/employees';
import { auditStmt } from '../repos/outbox';

export const me = new Hono<AppEnv>()
  .get('/', async (c) => {
    const user = c.get('user');
    const employee = (await employees.profile(c.env.DB, user.id))!;
    return c.json<Me>({ employee, roles: user.roles, nav: navFor(user.roles) });
  })
  .patch('/', validate('json', profileUpdateSchema), async (c) => {
    const user = c.get('user');
    const data = c.req.valid('json');
    const stmt = employees.updateProfileStmt(c.env.DB, user.id, data);
    if (stmt)
      await c.env.DB.batch([
        stmt,
        auditStmt(c.env.DB, user.id, 'profile.updated', 'employee', user.id, Object.keys(data)),
      ]);
    return c.json({ ok: true });
  });
