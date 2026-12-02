import { describe, expect, it } from 'vitest';
import { balance, call, credit, db, EMPLOYEE, HOD, HR, MANAGER, workday } from './helpers';

const apply = (as: string, leaveType: string, from: string, to = from, extra: object = {}) =>
  call<{ id: number; details: { code: string }[] }>('/leave/requests', {
    as,
    method: 'POST',
    json: { leaveType, from, to, fromHalf: 'full', toHalf: 'full', reason: 'Family function', ...extra },
  });
const queue = (as: string, scope = 'mine') =>
  call<{ stepId: number; requestId: number }[]>(`/approvals?scope=${scope}`, { as });
const stepFor = async (as: string, requestId: number) =>
  (await queue(as)).body.find((q) => q.requestId === requestId)!.stepId;
const act = (as: string, stepId: number, json: object) =>
  call(`/approvals/${stepId}`, { as, method: 'POST', json });

describe('leave lifecycle', () => {
  it('CL: apply → manager approves → ledger debit → balance; overlap blocked', async () => {
    const day = await workday(10);
    const year = Number(day.slice(0, 4));
    await credit(751, 'CL', day, 5);
    const before = (await balance(EMPLOYEE, 'CL', year))!.available;

    const preview = await call('/leave/preview', {
      as: EMPLOYEE,
      method: 'POST',
      json: { leaveType: 'CL', from: day, to: day, fromHalf: 'full', toHalf: 'full' },
    });
    expect(preview.body).toMatchObject({
      days: 1,
      availableBefore: before,
      route: [{ role: 'RM', approverName: 'Manager Demo' }],
    });

    const { body } = await apply(EMPLOYEE, 'CL', day);
    expect((await balance(EMPLOYEE, 'CL', year))!.pending).toBe(1);
    expect((await apply(EMPLOYEE, 'CL', day)).status).toBe(422); // overlap

    expect((await act(MANAGER, await stepFor(MANAGER, body.id), { action: 'approve' })).body).toEqual({
      status: 'approved',
    });
    expect(await balance(EMPLOYEE, 'CL', year)).toMatchObject({ available: before - 1, pending: 0 });
    const debit = await db()
      .prepare(`SELECT days FROM leave_ledger WHERE request_id = ? AND entry_type = 'debit'`)
      .bind(body.id)
      .first();
    expect(debit).toEqual({ days: -1 });

    // email to the employee was queued in the same batch
    const mail = await db()
      .prepare(`SELECT to_addresses FROM email_outbox WHERE event = 'approved' ORDER BY id DESC`)
      .first();
    expect(mail).toEqual({ to_addresses: EMPLOYEE });
  });

  it('PL goes RM → HR (HOD skipped when RM is also HOD) and only the final step debits', async () => {
    const day = await workday(20);
    await credit(900, 'PL', day, 10);
    const { body } = await apply(MANAGER, 'PL', day);
    const steps = await db()
      .prepare(`SELECT step_role, approver_id, status FROM request_steps WHERE request_id = ? ORDER BY seq`)
      .bind(body.id)
      .all();
    expect(steps.results).toEqual([
      { step_role: 'RM', approver_id: 902, status: 'pending' },
      { step_role: 'HR', approver_id: null, status: 'waiting' },
    ]);
    expect((await act(HOD, await stepFor(HOD, body.id), { action: 'approve' })).body).toEqual({
      status: 'pending',
    });
    expect(
      await db().prepare(`SELECT 1 FROM leave_ledger WHERE request_id = ?`).bind(body.id).first(),
    ).toBeNull();
    expect((await act(HR, await stepFor(HR, body.id), { action: 'approve' })).body).toEqual({
      status: 'approved',
    });
  });

  it('rejection needs a comment; nobody approves their own leave; HR override needs a reason', async () => {
    const day = await workday(30);
    await credit(751, 'CL', day, 5);
    const { body } = await apply(EMPLOYEE, 'CL', day);
    const step = await stepFor(MANAGER, body.id);
    expect((await act(MANAGER, step, { action: 'reject' })).body.error).toBe('Add a comment when rejecting');
    expect((await act(EMPLOYEE, step, { action: 'approve' })).status).toBe(403); // not an approver
    expect((await act(HR, step, { action: 'approve' })).body.error).toBe('An override reason is required');
    expect(
      (await act(HR, step, { action: 'reject', comment: 'Clash', overrideReason: 'Manager away' })).status,
    ).toBe(200);
    const s = await db()
      .prepare(`SELECT status, is_override FROM request_steps WHERE id = ?`)
      .bind(step)
      .first();
    expect(s).toEqual({ status: 'rejected', is_override: 1 });
  });

  it('cancelling approved future leave returns the days', async () => {
    const day = await workday(40);
    const year = Number(day.slice(0, 4));
    await credit(751, 'CL', day, 5);
    const { body } = await apply(EMPLOYEE, 'CL', day);
    await act(MANAGER, await stepFor(MANAGER, body.id), { action: 'approve' });
    const mid = (await balance(EMPLOYEE, 'CL', year))!.available;
    expect((await call(`/leave/requests/${body.id}/withdraw`, { as: EMPLOYEE, method: 'POST' })).status).toBe(
      200,
    );
    expect((await balance(EMPLOYEE, 'CL', year))!.available).toBe(mid + 1);
    expect((await call(`/leave/requests/${body.id}/withdraw`, { as: EMPLOYEE, method: 'POST' })).status).toBe(
      409,
    );
  });

  it('policy: CL max 2 consecutive days; ML only for women', async () => {
    const from = await workday(50);
    await credit(751, 'CL', from, 10);
    const to = new Date(Date.parse(from) + 6 * 86_400_000).toISOString().slice(0, 10);
    const r = await apply(EMPLOYEE, 'CL', from, to);
    expect(r.status).toBe(422);
    expect(r.body.details.map((d) => d.code)).toContain('max_consecutive');
    const types = await call<{ code: string }[]>('/leave/types', { as: EMPLOYEE });
    expect(types.body.map((t) => t.code)).not.toContain('ML');
  });
});

describe('permissions', () => {
  it.each([
    ['/hr/employees', 'GET'],
    ['/hr/balances', 'GET'],
    ['/hr/holidays', 'GET'],
    ['/admin/year-end', 'GET'],
    ['/approvals', 'GET'],
  ])('an employee cannot use %s', async (path, method) => {
    expect((await call(path, { as: EMPLOYEE, method })).status).toBe(403);
  });

  it('a manager sees only their own approval queue, not all', async () => {
    const r = await call<{ isMine: boolean }[]>('/approvals?scope=all', { as: MANAGER });
    expect(r.status).toBe(200);
    expect(r.body.every((q) => q.isMine)).toBe(true);
  });
});
