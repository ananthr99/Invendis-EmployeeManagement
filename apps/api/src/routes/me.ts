import { Hono } from 'hono';
import { validate } from '../lib/validate';
import { changePasswordSchema, navFor, profileUpdateSchema, type Me } from '@portal/shared';
import type { AppEnv } from '../env';
import { passwordHashOf } from '../repos/auth';
import * as employees from '../repos/employees';
import { changePassword } from '../services/authService';
import { auditStmt } from '../repos/outbox';

export const me = new Hono<AppEnv>()
  .get('/', async (c) => {
    const user = c.get('user');
    const [employee, hash] = await Promise.all([
      employees.profile(c.env.DB, user.id),
      passwordHashOf(c.env.DB, user.id),
    ]);
    return c.json<Me>({
      employee: employee!,
      roles: user.roles,
      nav: navFor(user.roles),
      authMethod: c.get('authMethod'),
      hasPassword: hash !== null,
    });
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
  })
  .post('/password', validate('json', changePasswordSchema), async (c) => {
    const { currentPassword, newPassword } = c.req.valid('json');
    await changePassword(c, currentPassword, newPassword);
    return c.json({ ok: true });
  });
