import { useState } from 'react';
import { useLocation } from 'react-router';
import type { LeaveRequest } from '@portal/shared';
import { useRequests, useWithdraw } from '../api/hooks';
import {
  Button,
  Card,
  ErrorText,
  fmtRange,
  Loading,
  PageHeader,
  StatusBadge,
  ROLE_LABEL,
  today,
  TypeBadge,
} from '../components/ui';

export default function MyLeaves() {
  const [year, setYear] = useState(new Date().getFullYear());
  const requests = useRequests(year);
  const withdraw = useWithdraw();
  const todayIso = today();
  const flash = (useLocation().state as { flash?: string } | null)?.flash;

  const confirmWithdraw = (r: LeaveRequest) => {
    const verb = r.status === 'pending' ? 'Withdraw' : 'Cancel';
    const extra = r.status === 'approved' ? ' The days will be returned to your balance.' : '';
    if (window.confirm(`${verb} your ${r.leaveType} request for ${fmtRange(r.from, r.to)}?${extra}`))
      withdraw.mutate(r.id);
  };

  return (
    <>
      <PageHeader
        title="My leaves"
        actions={
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {[0, 1].map((d) => (
              <option key={d}>{new Date().getFullYear() - d}</option>
            ))}
          </select>
        }
      />
      {flash && !withdraw.isSuccess && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {flash}
        </p>
      )}
      {withdraw.isSuccess && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Done. Your approvers have been notified.
        </p>
      )}
      {withdraw.error && <ErrorText error={withdraw.error} />}
      <Card title={`Applications – ${year}`}>
        {requests.isLoading && <Loading />}
        {requests.data?.length === 0 && <p className="text-sm text-muted">No applications this year.</p>}
        <ul className="divide-y divide-line">
          {requests.data?.map((r) => {
            const canWithdraw = r.status === 'pending' || (r.status === 'approved' && r.from > todayIso);
            return (
              <li key={r.id} className="flex flex-col gap-2 py-4">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <TypeBadge code={r.leaveType} />
                  <span className="font-semibold">{fmtRange(r.from, r.to)}</span>
                  <span className="text-muted">{r.days} day(s)</span>
                  <span className="grow truncate text-slate-600">{r.reason}</span>
                  <StatusBadge status={r.status} />
                  {canWithdraw && (
                    <Button
                      variant="secondary"
                      className="h-9"
                      onClick={() => confirmWithdraw(r)}
                      disabled={withdraw.isPending}
                    >
                      {r.status === 'pending' ? 'Withdraw' : 'Cancel'}
                    </Button>
                  )}
                </div>
                <ol className="flex flex-wrap items-center gap-1.5 text-xs">
                  {r.steps.map((s) => (
                    <li
                      key={s.seq}
                      className={
                        s.status === 'pending'
                          ? 'rounded-md bg-amber-50 px-2 py-1 font-semibold text-amber-900'
                          : s.status === 'approved'
                            ? 'rounded-md bg-emerald-50 px-2 py-1 text-emerald-800'
                            : 'rounded-md bg-slate-100 px-2 py-1 text-slate-600'
                      }
                    >
                      {ROLE_LABEL[s.role] ?? s.role}: {s.actedByName ?? s.approverName ?? 'HR team'} ·{' '}
                      {s.status}
                      {s.isOverride && ' (HR override)'}
                    </li>
                  ))}
                </ol>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
