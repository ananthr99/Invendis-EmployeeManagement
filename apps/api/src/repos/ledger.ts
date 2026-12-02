import type { BalanceRow, LedgerEntry, LedgerEntryInput } from '@portal/shared';

/** Balances of active employees for a year, pivoted per employee. */
export async function balanceTable(db: D1Database, year: number, search?: string): Promise<BalanceRow[]> {
  const args: unknown[] = [year];
  let filter = '';
  if (search) {
    filter = `AND (e.full_name LIKE ? OR e.email LIKE ? OR CAST(e.id AS TEXT) = ?)`;
    args.push(`%${search}%`, `%${search}%`, search);
  }
  const { results } = await db
    .prepare(
      `SELECT e.id AS employeeId, e.full_name AS fullName, d.name AS department,
              b.leave_type AS leaveType, b.credited, b.used, b.pending, b.available
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN v_leave_balance b ON b.employee_id = e.id AND b.year = ?
       WHERE e.employment_status <> 'exited' ${filter}
       ORDER BY e.full_name`,
    )
    .bind(...args)
    .all<{
      employeeId: number;
      fullName: string;
      department: string | null;
      leaveType: string | null;
      credited: number;
      used: number;
      pending: number;
      available: number;
    }>();
  const rows = new Map<number, BalanceRow>();
  for (const r of results) {
    const row = rows.get(r.employeeId) ?? {
      employeeId: r.employeeId,
      fullName: r.fullName,
      department: r.department,
      balances: {},
    };
    if (r.leaveType)
      row.balances[r.leaveType] = {
        credited: r.credited,
        used: r.used,
        pending: r.pending,
        available: r.available,
      };
    rows.set(r.employeeId, row);
  }
  return [...rows.values()];
}

export async function entries(db: D1Database, employeeId: number, year: number): Promise<LedgerEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.leave_type AS leaveType, l.entry_date AS entryDate, l.entry_type AS entryType, l.days,
              l.request_id AS requestId, l.note, c.full_name AS createdByName, l.created_at AS createdAt
       FROM leave_ledger l LEFT JOIN employees c ON c.id = l.created_by
       WHERE l.employee_id = ? AND l.year = ?
       ORDER BY l.entry_date DESC, l.id DESC`,
    )
    .bind(employeeId, year)
    .all<LedgerEntry>();
  return results;
}

export const insertStmt = (db: D1Database, e: LedgerEntryInput, entryDate: string, createdBy: number) =>
  db
    .prepare(
      `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(e.employeeId, e.leaveType, e.year, entryDate, e.entryType, e.days, e.note, createdBy);
