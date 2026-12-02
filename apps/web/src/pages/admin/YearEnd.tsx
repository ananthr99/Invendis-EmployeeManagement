import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { YearEndPreview } from '@portal/shared';
import { api } from '../../api/client';
import {
  Button,
  Card,
  cx,
  ErrorText,
  Field,
  fieldClass,
  Loading,
  PageHeader,
  SuccessText,
} from '../../components/ui';

const n = (v: number) => (v > 0 ? `+${v}` : String(v));

export default function YearEnd() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [confirm, setConfirm] = useState('');
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['year-end', year],
    queryFn: () => api<YearEndPreview>(`/admin/year-end?year=${year}`),
  });
  const run = useMutation({
    mutationFn: () =>
      api<{ employees: number; entries: number }>('/admin/year-end', {
        method: 'POST',
        json: { year, confirm },
      }),
    onSuccess: () => {
      setConfirm('');
      void qc.invalidateQueries();
    },
  });
  const blocked = !!data?.alreadyRun || !!data?.pendingRequests;

  return (
    <>
      <PageHeader
        title="Year-end"
        subtitle="Close a leave year: CL lapses, PL carries forward (capped), next year's credits are added."
        actions={
          <select
            aria-label="Year to close"
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              run.reset();
            }}
            className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {[thisYear - 1, thisYear].map((y) => (
              <option key={y} value={y}>
                Close {y} → open {y + 1}
              </option>
            ))}
          </select>
        }
      />

      {run.data && (
        <SuccessText>
          Year-end {year} done: {run.data.entries} ledger entries for {run.data.employees} employees. Balances
          for {year + 1} are ready.
        </SuccessText>
      )}
      {isLoading && <Loading />}
      {error && <ErrorText error={error} />}

      {data && (
        <>
          {data.alreadyRun && (
            <p className="rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
              {year} was closed on {data.alreadyRun.ranAt}
              {data.alreadyRun.ranByName ? ` by ${data.alreadyRun.ranByName}` : ''}. It can only be run once.
            </p>
          )}
          {!data.alreadyRun && data.pendingRequests > 0 && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {data.pendingRequests} leave request(s) in {year} are still pending. Approve or reject them
              first (see Approvals → All pending), otherwise a later approval would make the closed year
              negative.
            </p>
          )}

          <Card title={`Preview · ${data.lines.length} employees`}>
            <p className="-mt-1 mb-3 text-xs text-muted">
              Days worked = working days in {year} (own weekly offs and location holidays, from joining or 1
              Jan) minus approved leave. PL earned = 1.5 per 20 days worked.
            </p>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[900px] text-right text-sm tabular-nums">
                <thead className="text-xs text-muted uppercase">
                  <tr>
                    <th className="px-5 py-2 text-left font-semibold">Employee</th>
                    <th className="px-2 py-2 font-semibold">CL closing</th>
                    <th className="px-2 py-2 font-semibold">CL lapse</th>
                    <th className="border-r border-line px-2 py-2 font-semibold">CL {year + 1}</th>
                    <th className="px-2 py-2 font-semibold">PL closing</th>
                    <th className="px-2 py-2 font-semibold">Carry</th>
                    <th className="px-2 py-2 font-semibold">Lapse</th>
                    <th className="px-2 py-2 font-semibold">Days worked</th>
                    <th className="px-2 py-2 font-semibold">Earned</th>
                    <th className="px-5 py-2 font-semibold">PL {year + 1}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.lines.map((l) => (
                    <tr key={l.employeeId}>
                      <td className="px-5 py-2.5 text-left">
                        <span className="font-semibold">{l.fullName}</span>
                        <span className="block text-xs text-muted">
                          {l.employeeId}
                          {l.onProbation ? ' · probation (no CL)' : ''}
                        </span>
                      </td>
                      <td className="px-2">{l.clClosing}</td>
                      <td className={cx('px-2', l.clLapse < 0 && 'text-red-700')}>
                        {l.clLapse ? n(l.clLapse) : '—'}
                      </td>
                      <td className="border-r border-line px-2 font-semibold">{l.clOpening}</td>
                      <td className="px-2">{l.plClosing}</td>
                      <td className="px-2">{l.plCarry}</td>
                      <td className={cx('px-2', l.plLapse < 0 && 'text-red-700')}>
                        {l.plLapse ? n(l.plLapse) : '—'}
                      </td>
                      <td className="px-2">{l.daysWorked}</td>
                      <td className="px-2 text-emerald-700">{l.plCredit ? n(l.plCredit) : '—'}</td>
                      <td className="px-5 font-semibold">{l.plOpening}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {!blocked && (
            <Card title={`Run year-end ${year}`}>
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  run.mutate();
                }}
              >
                <p className="text-sm text-slate-700">
                  This writes the lapses for {year} and the opening entries for {year + 1} shown above. It
                  runs once and can't be undone automatically (HR can still correct individuals with
                  adjustments).
                </p>
                <Field label={`Type ${year} to confirm`}>
                  <input
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    inputMode="numeric"
                    className={cx(fieldClass, 'max-w-40')}
                  />
                </Field>
                {run.error && <ErrorText error={run.error} />}
                <div>
                  <Button type="submit" disabled={confirm !== String(year) || run.isPending}>
                    {run.isPending ? 'Running…' : `Close ${year}`}
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </>
      )}
    </>
  );
}
