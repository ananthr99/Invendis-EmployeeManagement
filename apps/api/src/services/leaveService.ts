import { buildRoute, checkPolicy, countLeaveDays, hasBlocking, yearOf } from '@portal/leave-rules';
import type { LeaveApply, LeaveDraft, PreviewResult } from '@portal/shared';
import type { CurrentUser, Env } from '../env';
import { fail, istToday } from '../lib/http';
import * as employees from '../repos/employees';
import * as holidays from '../repos/holidays';
import * as leave from '../repos/leave';
import * as approvals from '../repos/approvals';
import { auditStmt, emailStmt, setting } from '../repos/outbox';
import * as emails from './emails';

async function evaluate(env: Env, user: CurrentUser, d: LeaveDraft) {
  if (yearOf(d.from) !== yearOf(d.to)) fail(400, 'Split leave that crosses 31 Dec into two requests');
  const policy = await leave.policy(env.DB, d.leaveType);
  if (!policy) fail(400, 'Unknown leave type');
  const p = policy!;

  const count = countLeaveDays({
    from: d.from,
    to: d.to,
    fromHalf: d.fromHalf,
    toHalf: d.toHalf,
    unit: p.dayUnit,
    sandwich: p.sandwich,
    weeklyOff: user.weeklyOff.split(',').map(Number),
    holidays: await holidays.datesFor(env.DB, d.from, d.to, user.locationId),
  });
  const availableBefore = p.tracked ? await leave.available(env.DB, user.id, p.code, yearOf(d.from)) : null;
  const issues = checkPolicy({
    policy: p,
    count,
    from: d.from,
    today: istToday(),
    usesHalfDay: d.fromHalf !== 'full' || d.toHalf !== 'full',
    employee: { gender: user.gender, onProbation: user.employmentStatus === 'probation' },
    availableBefore,
    overlapsExisting: await leave.hasOverlap(env.DB, user.id, d.from, d.to),
  });
  const route = buildRoute(p.approvalRoute, { managerId: user.managerId, hodId: user.hodId });
  return { policy: p, count, availableBefore, issues, route };
}

export async function preview(env: Env, user: CurrentUser, d: LeaveDraft): Promise<PreviewResult> {
  const r = await evaluate(env, user, d);
  return {
    days: r.count.days,
    breakdown: r.count.breakdown,
    availableBefore: r.availableBefore,
    availableAfter: r.availableBefore === null ? null : r.availableBefore - r.count.days,
    route: await Promise.all(
      r.route.map(async (s) => ({
        role: s.role,
        approverName: await employees.nameOf(env.DB, s.approverId),
      })),
    ),
    issues: r.issues,
  };
}

export async function apply(env: Env, user: CurrentUser, a: LeaveApply): Promise<{ id: number }> {
  const r = await evaluate(env, user, a);
  if (hasBlocking(r.issues)) fail(422, 'This request breaks leave policy', r.issues);

  const first = r.route[0]!;
  const approverEmails =
    first.approverId !== null
      ? await employees.emailsOf(env.DB, [first.approverId])
      : await approvals.roleEmails(env.DB, first.role === 'MGMT' ? 'management' : 'hr');
  const hrMailbox = await setting(env.DB, 'hr_mailbox');
  const summary = {
    employeeName: user.fullName,
    employeeId: user.id,
    leaveType: r.policy.name,
    from: a.from,
    to: a.to,
    reason: a.reason,
    days: r.count.days,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const id = await leave.nextRequestId(env.DB);
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO leave_requests (id, employee_id, leave_type, from_date, to_date, from_half, to_half, days, reason, contact_phone, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          id,
          user.id,
          a.leaveType,
          a.from,
          a.to,
          a.fromHalf,
          a.toHalf,
          r.count.days,
          a.reason,
          a.contactPhone || null,
          user.id,
        ),
        ...r.route.map((s) =>
          env.DB.prepare(
            `INSERT INTO request_steps (request_id, seq, step_role, approver_id, status) VALUES (?, ?, ?, ?, ?)`,
          ).bind(id, s.seq, s.role, s.approverId, s.status),
        ),
        emailStmt(
          env.DB,
          'applied',
          [...approverEmails, ...(hrMailbox ? [hrMailbox] : [])],
          emails.subject('application', summary),
          emails.toApprover(summary, env.APP_URL),
        ),
        auditStmt(env.DB, user.id, 'leave.applied', 'leave_request', id, {
          days: r.count.days,
          type: a.leaveType,
        }),
      ]);
      return { id };
    } catch (e) {
      if (!String(e).includes('UNIQUE') || attempt === 2) throw e;
    }
  }
  return fail(500, 'Could not save request');
}

export async function withdraw(env: Env, user: CurrentUser, id: number): Promise<void> {
  const req = await leave.request(env.DB, id);
  if (!req || req.employeeId !== user.id) fail(404, 'Request not found');
  const r = req!;
  const today = istToday();
  const db = env.DB;

  if (r.status === 'pending') {
    await db.batch([
      db
        .prepare(
          `UPDATE leave_requests SET status = 'withdrawn', decided_at = datetime('now') WHERE id = ? AND status = 'pending'`,
        )
        .bind(id),
      db
        .prepare(
          `UPDATE request_steps SET status = 'skipped' WHERE request_id = ? AND status IN ('pending', 'waiting')`,
        )
        .bind(id),
      auditStmt(db, user.id, 'leave.withdrawn', 'leave_request', id),
    ]);
  } else if (r.status === 'approved' && r.from > today) {
    await db.batch([
      db
        .prepare(
          `UPDATE leave_requests SET status = 'cancelled', decided_at = datetime('now') WHERE id = ? AND status = 'approved'`,
        )
        .bind(id),
      db
        .prepare(
          `INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, request_id, note, created_by)
         VALUES (?, ?, ?, ?, 'reversal', ?, ?, 'Cancelled before start', ?)`,
        )
        .bind(user.id, r.leaveType, yearOf(r.from), today, r.days, id, user.id),
      auditStmt(db, user.id, 'leave.cancelled', 'leave_request', id),
    ]);
  } else {
    fail(409, 'Only pending requests, or approved requests that have not started, can be withdrawn');
  }

  const { results } = await db
    .prepare(`SELECT approver_id AS a FROM request_steps WHERE request_id = ? AND approver_id IS NOT NULL`)
    .bind(id)
    .all<{ a: number }>();
  const to = await employees.emailsOf(
    db,
    results.map((x) => x.a),
  );
  if (to.length) {
    const s = {
      employeeName: user.fullName,
      employeeId: user.id,
      leaveType: r.leaveType,
      from: r.from,
      to: r.to,
      days: r.days,
      reason: r.reason,
    };
    await emailStmt(
      db,
      'withdrawn',
      to,
      emails.subject('withdrawn', s),
      emails.withdrawn(s, env.APP_URL),
    ).run();
  }
}
