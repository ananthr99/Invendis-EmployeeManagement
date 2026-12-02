import type { LeavePolicy } from '@portal/leave-rules';
import type { Balance, LeaveRequest, LeaveTypeInfo, RequestStep } from '@portal/shared';

export interface PolicyRow extends LeavePolicy {
  tracked: boolean; // has a balance (annual, monthly or carry-forward)
}

export async function policy(db: D1Database, code: string): Promise<PolicyRow | null> {
  const r = await db
    .prepare(
      `SELECT code, name, day_unit AS dayUnit, gender_only AS genderOnly, allow_probation AS allowProbation,
              max_consecutive AS maxConsecutive, advance_days AS advanceDays, past_days AS pastDays, sandwich,
              half_day AS halfDay, allow_negative AS allowNegative, approval_route AS approvalRoute,
              (annual_credit IS NOT NULL OR monthly_quota IS NOT NULL OR carry_forward_cap IS NOT NULL) AS tracked
       FROM leave_types WHERE code = ? AND active = 1`,
    )
    .bind(code)
    .first<Record<string, unknown>>();
  if (!r) return null;
  return {
    ...(r as unknown as PolicyRow),
    allowProbation: !!r.allowProbation,
    sandwich: !!r.sandwich,
    halfDay: !!r.halfDay,
    allowNegative: !!r.allowNegative,
    tracked: !!r.tracked,
  };
}

export async function typesFor(db: D1Database, gender: string | null): Promise<LeaveTypeInfo[]> {
  const { results } = await db
    .prepare(
      `SELECT code, name, description, half_day AS halfDay FROM leave_types
       WHERE active = 1 AND (gender_only IS NULL OR gender_only = ?) ORDER BY rowid`,
    )
    .bind(gender)
    .all<Omit<LeaveTypeInfo, 'halfDay'> & { halfDay: number }>();
  return results.map((t) => ({ ...t, halfDay: !!t.halfDay }));
}

export async function balances(db: D1Database, employeeId: number, year: number): Promise<Balance[]> {
  const { results } = await db
    .prepare(
      `SELECT b.leave_type AS leaveType, t.name, b.credited, b.used, b.pending, b.available
       FROM v_leave_balance b JOIN leave_types t ON t.code = b.leave_type
       WHERE b.employee_id = ? AND b.year = ? ORDER BY t.rowid`,
    )
    .bind(employeeId, year)
    .all<Balance>();
  return results;
}

export async function available(
  db: D1Database,
  employeeId: number,
  type: string,
  year: number,
): Promise<number> {
  const r = await db
    .prepare(`SELECT available FROM v_leave_balance WHERE employee_id = ? AND leave_type = ? AND year = ?`)
    .bind(employeeId, type, year)
    .first<{ available: number }>();
  return r?.available ?? 0;
}

export async function hasOverlap(
  db: D1Database,
  employeeId: number,
  from: string,
  to: string,
): Promise<boolean> {
  const r = await db
    .prepare(
      `SELECT 1 FROM leave_requests
       WHERE employee_id = ? AND status IN ('pending', 'approved') AND from_date <= ? AND to_date >= ? LIMIT 1`,
    )
    .bind(employeeId, to, from)
    .first();
  return r !== null;
}

export async function nextRequestId(db: D1Database): Promise<number> {
  const r = await db
    .prepare(`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM leave_requests`)
    .first<{ id: number }>();
  return r!.id;
}

export async function requests(db: D1Database, employeeId: number, year: number): Promise<LeaveRequest[]> {
  const [reqs, steps] = await db.batch([
    db
      .prepare(
        `SELECT id, leave_type AS leaveType, from_date AS "from", to_date AS "to", days, reason, status, created_at AS createdAt
         FROM leave_requests WHERE employee_id = ? AND substr(from_date, 1, 4) = ? ORDER BY from_date DESC`,
      )
      .bind(employeeId, String(year)),
    db
      .prepare(
        `SELECT s.request_id AS requestId, s.seq, s.step_role AS role, a.full_name AS approverName, s.status,
                x.full_name AS actedByName, s.acted_at AS actedAt, s.comment, s.is_override AS isOverride
         FROM request_steps s
         JOIN leave_requests r ON r.id = s.request_id
         LEFT JOIN employees a ON a.id = s.approver_id
         LEFT JOIN employees x ON x.id = s.acted_by
         WHERE r.employee_id = ? AND substr(r.from_date, 1, 4) = ? ORDER BY s.seq`,
      )
      .bind(employeeId, String(year)),
  ]);
  const byRequest = new Map<number, RequestStep[]>();
  for (const s of (steps?.results ?? []) as (Omit<RequestStep, 'isOverride'> & {
    requestId: number;
    isOverride: number;
  })[]) {
    const list = byRequest.get(s.requestId) ?? [];
    const { requestId: _r, ...step } = s;
    list.push({ ...step, isOverride: !!s.isOverride });
    byRequest.set(s.requestId, list);
  }
  return ((reqs?.results ?? []) as Omit<LeaveRequest, 'steps'>[]).map((r) => ({
    ...r,
    steps: byRequest.get(r.id) ?? [],
  }));
}

export interface RequestRow {
  id: number;
  employeeId: number;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  reason: string;
  status: string;
}

export async function request(db: D1Database, id: number): Promise<RequestRow | null> {
  return db
    .prepare(
      `SELECT id, employee_id AS employeeId, leave_type AS leaveType, from_date AS "from", to_date AS "to", days, reason, status
       FROM leave_requests WHERE id = ?`,
    )
    .bind(id)
    .first();
}
