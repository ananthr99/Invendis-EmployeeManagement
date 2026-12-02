import { yearOf } from '@portal/leave-rules';
import type { ApprovalAction } from '@portal/shared';
import type { CurrentUser, Env } from '../env';
import { fail, istToday } from '../lib/http';
import * as approvals from '../repos/approvals';
import * as employees from '../repos/employees';
import * as leave from '../repos/leave';
import { auditStmt, emailStmt } from '../repos/outbox';
import * as emails from './emails';

export async function act(
  env: Env,
  user: CurrentUser,
  stepId: number,
  a: ApprovalAction,
): Promise<{ status: string }> {
  const db = env.DB;
  const step = await approvals.step(db, stepId);
  if (!step) fail(404, 'Approval step not found');
  const s = step!;
  if (s.stepStatus !== 'pending' || s.requestStatus !== 'pending')
    fail(409, 'This request has already moved on');
  if (s.employeeId === user.id) fail(403, 'You cannot approve your own leave');

  const isMine =
    s.approverId === user.id ||
    (s.stepRole === 'HR' && user.roles.includes('hr')) ||
    (s.stepRole === 'MGMT' && user.roles.includes('management'));
  const isOverride = !isMine;
  if (isOverride && !user.roles.includes('hr')) fail(403, 'This request is not waiting for you');
  if (isOverride && !a.overrideReason) fail(400, 'An override reason is required');
  if (a.action === 'reject' && !a.comment) fail(400, 'Add a comment when rejecting');

  const req = (await leave.request(db, s.requestId))!;
  const emp = await employees.profile(db, req.employeeId);
  const policy = await leave.policy(db, req.leaveType);
  const summary = {
    employeeName: emp?.fullName ?? String(req.employeeId),
    employeeId: req.employeeId,
    leaveType: policy?.name ?? req.leaveType,
    from: req.from,
    to: req.to,
    days: req.days,
    reason: req.reason,
  };
  const comment =
    [a.comment, isOverride ? `Override: ${a.overrideReason}` : null].filter(Boolean).join(' · ') || null;
  const markStep = (status: 'approved' | 'rejected') =>
    db
      .prepare(
        `UPDATE request_steps SET status = ?, acted_by = ?, acted_at = datetime('now'), comment = ?, is_override = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .bind(status, user.id, comment, isOverride ? 1 : 0, stepId);

  if (a.action === 'reject') {
    await db.batch([
      markStep('rejected'),
      db
        .prepare(`UPDATE request_steps SET status = 'skipped' WHERE request_id = ? AND status = 'waiting'`)
        .bind(s.requestId),
      db
        .prepare(`UPDATE leave_requests SET status = 'rejected', decided_at = datetime('now') WHERE id = ?`)
        .bind(s.requestId),
      emailStmt(
        db,
        'rejected',
        [emp!.email],
        emails.subject('rejected', summary),
        emails.toEmployee(summary, env.APP_URL, 'rejected', a.comment),
      ),
      auditStmt(
        db,
        user.id,
        isOverride ? 'leave.rejected.override' : 'leave.rejected',
        'leave_request',
        s.requestId,
        { stepId },
      ),
    ]);
    return { status: 'rejected' };
  }

  const next = await approvals.nextWaiting(db, s.requestId, s.seq);
  if (next) {
    const to =
      next.approverId !== null
        ? await employees.emailsOf(db, [next.approverId])
        : await approvals.roleEmails(db, next.stepRole === 'MGMT' ? 'management' : 'hr');
    await db.batch([
      markStep('approved'),
      db.prepare(`UPDATE request_steps SET status = 'pending' WHERE id = ?`).bind(next.id),
      emailStmt(
        db,
        'step-approved',
        to,
        emails.subject('application', summary),
        emails.toApprover(summary, env.APP_URL),
      ),
      auditStmt(
        db,
        user.id,
        isOverride ? 'leave.step-approved.override' : 'leave.step-approved',
        'leave_request',
        s.requestId,
        { stepId },
      ),
    ]);
    return { status: 'pending' };
  }

  await db.batch([
    markStep('approved'),
    db
      .prepare(`UPDATE leave_requests SET status = 'approved', decided_at = datetime('now') WHERE id = ?`)
      .bind(s.requestId),
    db
      .prepare(
        `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, request_id, note, created_by)
         VALUES (?, ?, ?, ?, 'debit', ?, ?, 'Approved leave', ?)`,
      )
      .bind(req.employeeId, req.leaveType, yearOf(req.from), istToday(), -req.days, s.requestId, user.id),
    emailStmt(
      db,
      'approved',
      [emp!.email],
      emails.subject('approved', summary),
      emails.toEmployee(summary, env.APP_URL, 'approved', a.comment),
    ),
    auditStmt(
      db,
      user.id,
      isOverride ? 'leave.approved.override' : 'leave.approved',
      'leave_request',
      s.requestId,
      { stepId },
    ),
  ]);
  return { status: 'approved' };
}
