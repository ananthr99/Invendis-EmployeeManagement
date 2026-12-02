import type {
  EmployeeDetail,
  EmployeeListItem,
  EmployeeUpsert,
  Lookups,
  Me,
  ProfileUpdate,
  Role,
} from '@portal/shared';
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
    .all<EmployeeListItem>();
  return results;
}

const COLUMNS = `email, full_name, designation, department_id, location_id, gender, employment_status,
  joined_on, confirmed_on, exited_on, manager_id, hod_id, weekly_off`;
const values = (e: EmployeeUpsert) => [
  e.email,
  e.fullName,
  e.designation || null,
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
];

export const insertStmt = (db: D1Database, e: EmployeeUpsert) =>
  db
    .prepare(`INSERT INTO employees (id, ${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(e.id, ...values(e));

export const updateStmt = (db: D1Database, e: EmployeeUpsert) =>
  db
    .prepare(
      `UPDATE employees SET email = ?, full_name = ?, designation = ?, department_id = ?, location_id = ?, gender = ?,
         employment_status = ?, joined_on = ?, confirmed_on = ?, exited_on = ?, manager_id = ?, hod_id = ?,
         weekly_off = ?, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(...values(e), e.id);

/** Replaces the hand-assigned roles (hr, admin, management). */
export const setRolesStmts = (db: D1Database, id: number, roles: readonly string[]) => [
  db.prepare(`DELETE FROM employee_roles WHERE employee_id = ?`).bind(id),
  ...roles.map((r) => db.prepare(`INSERT INTO employee_roles (employee_id, role) VALUES (?, ?)`).bind(id, r)),
];

export async function assignedRoles(db: D1Database, id: number): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT role FROM employee_roles WHERE employee_id = ? ORDER BY role`)
    .bind(id)
    .all<{ role: string }>();
  return results.map((r) => r.role);
}

/** Editable record for the HR drawer. */
export async function detail(db: D1Database, id: number): Promise<EmployeeDetail | null> {
  const [row, roles, cred] = await Promise.all([
    db
      .prepare(
        `SELECT id, email, full_name AS fullName, designation, department_id AS departmentId, location_id AS locationId,
                gender, employment_status AS employmentStatus, joined_on AS joinedOn, confirmed_on AS confirmedOn,
                exited_on AS exitedOn, manager_id AS managerId, hod_id AS hodId, weekly_off AS weeklyOff
         FROM employees WHERE id = ?`,
      )
      .bind(id)
      .first<Omit<EmployeeDetail, 'roles' | 'hasPassword'>>(),
    assignedRoles(db, id),
    db.prepare(`SELECT 1 FROM employee_credentials WHERE employee_id = ?`).bind(id).first(),
  ]);
  if (!row) return null;
  return { ...row, roles: roles as EmployeeDetail['roles'], hasPassword: cred !== null };
}

export async function exists(db: D1Database, id: number): Promise<boolean> {
  return (await db.prepare(`SELECT 1 FROM employees WHERE id = ?`).bind(id).first()) !== null;
}

/** Id of the employee who already uses this email, if any. */
export async function emailOwner(db: D1Database, email: string): Promise<number | null> {
  const r = await db.prepare(`SELECT id FROM employees WHERE email = ?`).bind(email).first<{ id: number }>();
  return r?.id ?? null;
}

/** Active employees among the given ids (to validate manager / HOD choices). */
export async function activeIds(db: D1Database, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const { results } = await db
    .prepare(
      `SELECT id FROM employees WHERE employment_status <> 'exited' AND id IN (${ids.map(() => '?').join(',')})`,
    )
    .bind(...ids)
    .all<{ id: number }>();
  return new Set(results.map((r) => r.id));
}

/** True if `employeeId` appears in the reporting chain above `managerId` (would create a loop). */
export async function wouldLoop(db: D1Database, employeeId: number, managerId: number): Promise<boolean> {
  const r = await db
    .prepare(
      `WITH RECURSIVE chain(id, depth) AS (
         SELECT ?, 0
         UNION ALL
         SELECT e.manager_id, chain.depth + 1 FROM employees e JOIN chain ON e.id = chain.id
         WHERE e.manager_id IS NOT NULL AND chain.depth < 50
       )
       SELECT 1 FROM chain WHERE id = ? LIMIT 1`,
    )
    .bind(managerId, employeeId)
    .first();
  return r !== null;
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

export async function lookups(db: D1Database): Promise<Lookups> {
  const [d, l, t] = await db.batch([
    db.prepare(`SELECT id, name FROM departments ORDER BY name`),
    db.prepare(`SELECT id, name FROM locations ORDER BY name`),
    db.prepare(
      `SELECT code, name, gender_only AS genderOnly, allow_negative AS allowNegative FROM leave_types
       WHERE active = 1 ORDER BY rowid`,
    ),
  ]);
  return {
    departments: (d?.results ?? []) as Lookups['departments'],
    locations: (l?.results ?? []) as Lookups['locations'],
    leaveTypes: (
      (t?.results ?? []) as (Omit<Lookups['leaveTypes'][number], 'allowNegative'> & {
        allowNegative: number;
      })[]
    ).map((x) => ({ ...x, allowNegative: !!x.allowNegative })),
  };
}
