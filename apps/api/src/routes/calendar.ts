import { Hono } from 'hono';
import { can, type TeamCalendar } from '@portal/shared';
import type { AppEnv } from '../env';
import { fail, istToday } from '../lib/http';
import { permit } from '../middleware/auth';

/**
 * Month view of leave. Managers see their team (direct reports and people they are HOD of), including
 * people with no leave. HR/Admin see everyone who has leave that month.
 */
export const calendarRoutes = new Hono<AppEnv>().use(permit('calendar:team')).get('/', async (c) => {
  const user = c.get('user');
  const month = c.req.query('month') ?? istToday().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(400, 'month must be YYYY-MM');
  const start = `${month}-01`;
  const end = `${month}-31`;
  const all = can(user.roles, 'calendar:all') && c.req.query('scope') !== 'team';
  const db = c.env.DB;

  const [entries, members, holidays] = await db.batch([
    db
      .prepare(
        `SELECT r.id AS requestId, r.employee_id AS employeeId, r.leave_type AS leaveType,
                r.from_date AS "from", r.to_date AS "to", r.from_half AS fromHalf, r.to_half AS toHalf,
                r.days, r.status
         FROM leave_requests r JOIN employees e ON e.id = r.employee_id
         WHERE r.status IN ('pending', 'approved') AND r.from_date <= ?1 AND r.to_date >= ?2
           AND (?3 = 1 OR e.manager_id = ?4 OR e.hod_id = ?4)
         ORDER BY r.from_date`,
      )
      .bind(end, start, all ? 1 : 0, user.id),
    db
      .prepare(
        `SELECT e.id, e.full_name AS fullName, e.designation, e.weekly_off AS weeklyOff, e.location_id AS locationId
         FROM employees e
         WHERE e.employment_status <> 'exited' AND (
           (?1 = 0 AND (e.manager_id = ?2 OR e.hod_id = ?2))
           OR (?1 = 1 AND EXISTS (SELECT 1 FROM leave_requests r WHERE r.employee_id = e.id
                 AND r.status IN ('pending', 'approved') AND r.from_date <= ?3 AND r.to_date >= ?4))
         )
         ORDER BY e.full_name`,
      )
      .bind(all ? 1 : 0, user.id, end, start),
    db
      .prepare(
        `SELECT h.holiday_date AS date, h.name, h.applies_all AS appliesAll,
                (SELECT group_concat(location_id) FROM holiday_locations WHERE holiday_id = h.id) AS locationIds
         FROM holidays h WHERE h.holiday_date BETWEEN ? AND ? ORDER BY h.holiday_date`,
      )
      .bind(start, end),
  ]);

  return c.json<TeamCalendar>({
    month,
    scope: all ? 'all' : 'team',
    members: (members?.results ?? []) as TeamCalendar['members'],
    entries: (entries?.results ?? []) as TeamCalendar['entries'],
    holidays: (
      (holidays?.results ?? []) as {
        date: string;
        name: string;
        appliesAll: number;
        locationIds: string | null;
      }[]
    ).map((h) => ({
      date: h.date,
      name: h.name,
      locationIds: h.appliesAll ? [] : (h.locationIds?.split(',').map(Number) ?? []),
    })),
  });
});
