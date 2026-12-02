import type { EmployeeUpsert, Me, ProfileUpdate, Role } from '@portal/shared';
import type { CurrentUser } from '../env';

export async function findActiveByEmail(
  db: D1Database,
  email: string,
): Promise<Omit<CurrentUser, 'roles'> | null> {
  return db
    .prepare(
      `SELECT id, email, full_name AS fullName, gender, employment_status AS employmentStatus,
              manager_id AS managerId, hod_id AS hodId, location_id AS locationId, weekly_off AS weeklyOff
       FROM employees WHERE email = ? AND employment_status <> 'exited'`,
    )
    .bind(email)
    .first();
}

export async function rolesOf(db: D1Database, id: number): Promise<Role[]> {
  const { results } = await db
    .prepare(`SELECT role FROM v_employee_roles WHERE employee_id = ?`)
    .bind(id)
    .all<{ role: Role }>();
  return results.map((r) => r.role);
}

export async function profile(db: D1Database, id: number): Promise<Me['employee'] | null> {
  return db
    .prepare(
      `SELECT e.id, e.email, e.full_name AS fullName, e.designation, d.name AS department, l.name AS location,
              e.employment_status AS employmentStatus, e.joined_on AS joinedOn,
              m.full_name AS managerName, h.full_name AS hodName,
              e.mobile, e.personal_email AS personalEmail, e.emergency_name AS emergencyName,
              e.emergency_phone AS emergencyPhone, e.address, e.blood_group AS bloodGroup
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN locations l ON l.id = e.location_id
       LEFT JOIN employees m ON m.id = e.manager_id
       LEFT JOIN employees h ON h.id = e.hod_id
       WHERE e.id = ?`,
    )
    .bind(id)
    .first();
}

const PROFILE_COLUMNS: Record<keyof ProfileUpdate, string> = {
  mobile: 'mobile',
  personalEmail: 'personal_email',
  emergencyName: 'emergency_name',
  emergencyPhone: 'emergency_phone',
  address: 'address',
  bloodGroup: 'blood_group',
};

export function updateProfileStmt(
  db: D1Database,
  id: number,
  data: ProfileUpdate,
): D1PreparedStatement | null {
  const keys = (Object.keys(data) as (keyof ProfileUpdate)[]).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return null;
  const sets = keys.map((k) => `${PROFILE_COLUMNS[k]} = ?`).join(', ');
  return db
    .prepare(`UPDATE employees SET ${sets}, updated_at = datetime('now') WHERE id = ?`)
    .bind(...keys.map((k) => data[k] ?? null), id);
}

export async function list(
  db: D1Database,
  q: { search?: string; departmentId?: number; includeExited?: boolean },
) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (!q.includeExited) where.push(`e.employment_status <> 'exited'`);
  if (q.departmentId) {
    where.push('e.department_id = ?');
    args.push(q.departmentId);
  }
  if (q.search) {
    where.push(`(e.full_name LIKE ? OR e.email LIKE ? OR CAST(e.id AS TEXT) = ?)`);
    args.push(`%${q.search}%`, `%${q.search}%`, q.search);
  }
  const { results } = await db
    .prepare(
      `SELECT e.id, e.email, e.full_name AS fullName, e.designation, d.name AS department, l.name AS location,
              e.employment_status AS employmentStatus, m.full_name AS managerName, h.full_name AS hodName,
              (SELECT group_concat(role) FROM v_employee_roles r WHERE r.employee_id = e.id AND r.role <> 'employee') AS roles
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN locations l ON l.id = e.location_id
       LEFT JOIN employees m ON m.id = e.manager_id
       LEFT JOIN employees h ON h.id = e.hod_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY e.id`,
    )
    .bind(...args)
    .all();
  return results;
}

export function upsertStmts(db: D1Database, e: EmployeeUpsert): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO employees (id, email, full_name, designation, department_id, location_id, gender, employment_status,
           joined_on, confirmed_on, exited_on, manager_id, hod_id, weekly_off)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET email = excluded.email, full_name = excluded.full_name,
           designation = excluded.designation, department_id = excluded.department_id, location_id = excluded.location_id,
           gender = excluded.gender, employment_status = excluded.employment_status, joined_on = excluded.joined_on,
           confirmed_on = excluded.confirmed_on, exited_on = excluded.exited_on, manager_id = excluded.manager_id,
           hod_id = excluded.hod_id, weekly_off = excluded.weekly_off, updated_at = datetime('now')`,
      )
      .bind(
        e.id,
        e.email,
        e.fullName,
        e.designation,
        e.departmentId,
        e.locationId,
        e.gender,
        e.employmentStatus,
        e.joinedOn,
        e.confirmedOn,
        e.exitedOn,
        e.managerId,
        e.hodId,
        e.weeklyOff,
      ),
    db.prepare(`DELETE FROM employee_roles WHERE employee_id = ?`).bind(e.id),
    ...e.roles.map((r) =>
      db.prepare(`INSERT INTO employee_roles (employee_id, role) VALUES (?, ?)`).bind(e.id, r),
    ),
  ];
}

export async function emailsOf(db: D1Database, ids: number[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(`SELECT email FROM employees WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<{ email: string }>();
  return results.map((r) => r.email);
}

export async function nameOf(db: D1Database, id: number | null): Promise<string | null> {
  if (id === null) return null;
  const r = await db
    .prepare(`SELECT full_name AS n FROM employees WHERE id = ?`)
    .bind(id)
    .first<{ n: string }>();
  return r?.n ?? null;
}

export async function lookups(db: D1Database) {
  const [d, l] = await db.batch([
    db.prepare(`SELECT id, name FROM departments ORDER BY name`),
    db.prepare(`SELECT id, name FROM locations ORDER BY name`),
  ]);
  return { departments: d?.results ?? [], locations: l?.results ?? [] };
}
