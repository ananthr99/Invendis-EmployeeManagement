// SQL for password sign-in: credentials, sessions and one-time password links.

export interface CredentialRow {
  employeeId: number;
  email: string;
  fullName: string;
  passwordHash: string | null;
  failedAttempts: number;
  lockedUntil: string | null;
}

/** Active employee by email, with their credentials if they have set a password. */
export async function credentialsByEmail(db: D1Database, email: string): Promise<CredentialRow | null> {
  return db
    .prepare(
      `SELECT e.id AS employeeId, e.email, e.full_name AS fullName, c.password_hash AS passwordHash,
              COALESCE(c.failed_attempts, 0) AS failedAttempts, c.locked_until AS lockedUntil
       FROM employees e LEFT JOIN employee_credentials c ON c.employee_id = e.id
       WHERE e.email = ? AND e.employment_status <> 'exited'`,
    )
    .bind(email)
    .first();
}

export async function passwordHashOf(db: D1Database, employeeId: number): Promise<string | null> {
  const r = await db
    .prepare(`SELECT password_hash AS h FROM employee_credentials WHERE employee_id = ?`)
    .bind(employeeId)
    .first<{ h: string }>();
  return r?.h ?? null;
}

export const recordFailureStmt = (
  db: D1Database,
  employeeId: number,
  maxAttempts: number,
  lockMinutes: number,
) =>
  db
    .prepare(
      `UPDATE employee_credentials
       SET failed_attempts = failed_attempts + 1,
           locked_until = CASE WHEN failed_attempts + 1 >= ? THEN datetime('now', ?) ELSE locked_until END
       WHERE employee_id = ?`,
    )
    .bind(maxAttempts, `+${lockMinutes} minutes`, employeeId);

export const clearFailuresStmt = (db: D1Database, employeeId: number) =>
  db
    .prepare(`UPDATE employee_credentials SET failed_attempts = 0, locked_until = NULL WHERE employee_id = ?`)
    .bind(employeeId);

export const setPasswordStmt = (db: D1Database, employeeId: number, hash: string) =>
  db
    .prepare(
      `INSERT INTO employee_credentials (employee_id, password_hash) VALUES (?, ?)
       ON CONFLICT (employee_id) DO UPDATE SET password_hash = excluded.password_hash, failed_attempts = 0,
         locked_until = NULL, password_changed_at = datetime('now')`,
    )
    .bind(employeeId, hash);

export const createSessionStmt = (
  db: D1Database,
  idHash: string,
  employeeId: number,
  hours: number,
  userAgent: string | null,
) =>
  db
    .prepare(
      `INSERT INTO sessions (id, employee_id, expires_at, user_agent) VALUES (?, ?, datetime('now', ?), ?)`,
    )
    .bind(idHash, employeeId, `+${hours} hours`, userAgent?.slice(0, 300) ?? null);

/** Email of the employee behind a live session (null if expired, unknown, or the employee has exited). */
export async function sessionEmail(db: D1Database, idHash: string): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT e.email FROM sessions s JOIN employees e ON e.id = s.employee_id
       WHERE s.id = ? AND s.expires_at > datetime('now') AND e.employment_status <> 'exited'`,
    )
    .bind(idHash)
    .first<{ email: string }>();
  return r?.email ?? null;
}

export const deleteSessionStmt = (db: D1Database, idHash: string) =>
  db.prepare(`DELETE FROM sessions WHERE id = ?`).bind(idHash);

/** Sign out everywhere, optionally keeping one session (the one making the change). */
export const deleteSessionsStmt = (db: D1Database, employeeId: number, exceptIdHash: string | null = null) =>
  db.prepare(`DELETE FROM sessions WHERE employee_id = ? AND id IS NOT ?`).bind(employeeId, exceptIdHash);

export async function recentTokenExists(
  db: D1Database,
  employeeId: number,
  minutes: number,
): Promise<boolean> {
  const r = await db
    .prepare(
      `SELECT 1 FROM password_tokens WHERE employee_id = ? AND used_at IS NULL AND created_at > datetime('now', ?) LIMIT 1`,
    )
    .bind(employeeId, `-${minutes} minutes`)
    .first();
  return r !== null;
}

export const createTokenStmt = (
  db: D1Database,
  idHash: string,
  employeeId: number,
  purpose: 'setup' | 'reset',
  hours: number,
) =>
  db
    .prepare(
      `INSERT INTO password_tokens (id, employee_id, purpose, expires_at) VALUES (?, ?, ?, datetime('now', ?))`,
    )
    .bind(idHash, employeeId, purpose, `+${hours} hours`);

export async function liveToken(db: D1Database, idHash: string) {
  return db
    .prepare(
      `SELECT t.employee_id AS employeeId, t.purpose FROM password_tokens t JOIN employees e ON e.id = t.employee_id
       WHERE t.id = ? AND t.used_at IS NULL AND t.expires_at > datetime('now') AND e.employment_status <> 'exited'`,
    )
    .bind(idHash)
    .first<{ employeeId: number; purpose: 'setup' | 'reset' }>();
}

/** Marks the token used; the WHERE clause makes a second use of the same link a no-op. */
export const useTokenStmt = (db: D1Database, idHash: string) =>
  db
    .prepare(`UPDATE password_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL`)
    .bind(idHash);

/** Unused links for the employee become invalid once a password is set. */
export const expireTokensStmt = (db: D1Database, employeeId: number) =>
  db
    .prepare(`UPDATE password_tokens SET used_at = datetime('now') WHERE employee_id = ? AND used_at IS NULL`)
    .bind(employeeId);
