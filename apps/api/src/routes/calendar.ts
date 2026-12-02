import { Hono } from 'hono';
import { can } from '@portal/shared';
import type { AppEnv } from '../env';
import { fail, istToday } from '../lib/http';
import { permit } from '../middleware/auth';

export const calendarRoutes = new Hono<AppEnv>().use(permit('calendar:team')).get('/', async (c) => {
  const user = c.get('user');
  const month = c.req.query('month') ?? istToday().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) fail(400, 'month must be YYYY-MM');
  const start = `${month}-01`;
  const end = `${month}-31`;
  const all = can(user.roles, 'calendar:all');
  const { results } = await c.env.DB.prepare(
    `SELECT request_id AS requestId, employee_id AS employeeId, full_name AS employeeName, leave_type AS leaveType,
            from_date AS "from", to_date AS "to", days, status
     FROM v_team_calendar
     WHERE from_date <= ? AND to_date >= ? AND (? = 1 OR manager_id = ? OR hod_id = ?)
     ORDER BY full_name, from_date`,
  )
    .bind(end, start, all ? 1 : 0, user.id, user.id)
    .all();
  return c.json(results);
});
