import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './env';
import { authenticate } from './middleware/auth';
import { adminRoutes } from './routes/admin';
import { approvalRoutes } from './routes/approvals';
import { authRoutes } from './routes/auth';
import { calendarRoutes } from './routes/calendar';
import { holidayRoutes } from './routes/holidays';
import { hrRoutes } from './routes/hr';
import { leaveRoutes } from './routes/leave';
import { me } from './routes/me';

const app = new Hono<AppEnv>().basePath('/api');

app.use(secureHeaders());
app.get('/health', (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));
app.route('/auth', authRoutes); // public: sign in, sign out, forgot/reset password
app.use('*', authenticate);

export const routes = app
  .route('/me', me)
  .route('/leave', leaveRoutes)
  .route('/approvals', approvalRoutes)
  .route('/calendar', calendarRoutes)
  .route('/holidays', holidayRoutes)
  .route('/hr', hrRoutes)
  .route('/admin', adminRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  // Locally, show the real cause (e.g. "no such table" = run `pnpm db:reset:local`). Never in staging/production.
  const details = c.env.ENVIRONMENT === 'local' ? String(err) : undefined;
  return c.json({ error: 'Something went wrong', details }, 500);
});

export type ApiType = typeof routes;
export default app;
