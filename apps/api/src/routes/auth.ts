import { Hono } from 'hono';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  type ForgotPasswordResult,
} from '@portal/shared';
import type { AppEnv } from '../env';
import { fail } from '../lib/http';
import { validate } from '../lib/validate';
import * as auth from '../repos/auth';
import * as service from '../services/authService';

/** Public routes (no sign-in required). Mounted before the authenticate middleware. */
export const authRoutes = new Hono<AppEnv>()
  .use(async (c, next) => {
    // The session cookie is SameSite=Strict; also refuse cross-site form posts outright.
    if (c.req.method === 'POST' && !c.req.header('content-type')?.includes('application/json'))
      fail(415, 'Send JSON');
    await next();
  })
  /** 200 if the session cookie is valid. Used by the web app on load. */
  .get('/session', async (c) => {
    const id = await service.sessionIdHash(c);
    if (!id || !(await auth.sessionEmail(c.env.DB, id))) fail(401, 'Not signed in');
    return c.json({ ok: true });
  })
  .post('/login', validate('json', loginSchema), async (c) => {
    const { email, password } = c.req.valid('json');
    await service.login(c, email, password);
    return c.json({ ok: true });
  })
  .post('/logout', async (c) => {
    await service.logout(c);
    return c.json({ ok: true });
  })
  .post('/forgot-password', validate('json', forgotPasswordSchema), async (c) => {
    const devLink = await service.forgotPassword(c.env, c.req.valid('json').email);
    return c.json<ForgotPasswordResult>({
      message:
        'If that email belongs to an active employee, we have sent a link to set a new password. Check your inbox.',
      devLink,
    });
  })
  .post('/reset-password', validate('json', resetPasswordSchema), async (c) => {
    const { token, password } = c.req.valid('json');
    await service.resetPassword(c.env, token, password);
    return c.json({ ok: true });
  });
