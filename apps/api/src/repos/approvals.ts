import type { QueueItem } from '@portal/shared';
import type { CurrentUser } from '../env';

const MINE = `(q.approver_id = ?1 OR (q.step_role = 'HR' AND ?2 = 1) OR (q.step_role = 'MGMT' AND ?3 = 1))`;

export async function queue(db: D1Database, user: CurrentUser, scope: 'mine' | 'all'): Promise<QueueItem[]> {
  const isHr = user.roles.includes('hr') ? 1 : 0;
  const isMgmt = user.roles.includes('management') ? 1 : 0;
  const { results } = await db
    .prepare(
      `SELECT q.step_id AS stepId, q.request_id AS requestId, q.step_role AS stepRole, q.employee_id AS employeeId,
              q.full_name AS employeeName, q.designation, q.department, q.leave_type AS leaveType,
              q.from_date AS "from", q.to_date AS "to", q.days, q.reason, q.created_at AS createdAt,
              ${MINE} AS isMine
       FROM v_approval_queue q
       WHERE q.employee_id <> ?1 AND (?4 = 'all' OR ${MINE})
       ORDER BY q.from_date`,
    )
    .bind(user.id, isHr, isMgmt, scope)
    .all<Omit<QueueItem, 'isMine'> & { isMine: number }>();
  return results.map((r) => ({ ...r, isMine: !!r.isMine }));
}

export interface StepRow {
  stepId: number;
  requestId: number;
  seq: number;
  stepRole: 'RM' | 'HOD' | 'HR' | 'MGMT';
  approverId: number | null;
  stepStatus: string;
  requestStatus: string;
  employeeId: number;
}

export async function step(db: D1Database, stepId: number): Promise<StepRow | null> {
  return db
    .prepare(
      `SELECT s.id AS stepId, s.request_id AS requestId, s.seq, s.step_role AS stepRole, s.approver_id AS approverId,
              s.status AS stepStatus, r.status AS requestStatus, r.employee_id AS employeeId
       FROM request_steps s JOIN leave_requests r ON r.id = s.request_id WHERE s.id = ?`,
    )
    .bind(stepId)
    .first();
}

export async function nextWaiting(db: D1Database, requestId: number, afterSeq: number) {
  return db
    .prepare(
      `SELECT id, step_role AS stepRole, approver_id AS approverId FROM request_steps
       WHERE request_id = ? AND seq > ? AND status = 'waiting' ORDER BY seq LIMIT 1`,
    )
    .bind(requestId, afterSeq)
    .first<{ id: number; stepRole: string; approverId: number | null }>();
}

export async function roleEmails(db: D1Database, role: 'hr' | 'management'): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT e.email FROM employee_roles r JOIN employees e ON e.id = r.employee_id WHERE r.role = ?`)
    .bind(role)
    .all<{ email: string }>();
  return results.map((r) => r.email);
}
