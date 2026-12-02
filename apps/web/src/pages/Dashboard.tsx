import { Link } from 'react-router';
import { useBalances, useHolidays, useMe, useRequests } from '../api/hooks';
import {
  Card,
  ErrorText,
  fmtDate,
  fmtRange,
  Loading,
  PageHeader,
  StatusBadge,
  today,
  TypeBadge,
} from '../components/ui';

export default function Dashboard() {
  const me = useMe().data!;
  const balances = useBalances();
  const requests = useRequests();
  const holidays = useHolidays();
  const todayIso = today();
  const next = holidays.data?.find((h) => h.appliesToMe && h.date >= todayIso);

  return (
    <>
      <PageHeader
        title={`Hello, ${me.employee.fullName.split(' ')[0]}`}
        subtitle={[me.employee.designation, me.employee.location].filter(Boolean).join(' · ')}
        actions={
          <Link
            to="/apply"
            className="inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white"
          >
            + Apply leave
          </Link>
        }
      />

      {balances.error ? <ErrorText error={balances.error} /> : null}
      <section
        aria-label="Leave balance"
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4"
      >
        {balances.isLoading && <Loading />}
        {balances.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line bg-white p-5 text-sm text-muted">
            No leave balance has been credited for you this year yet. Contact HR if this looks wrong.
          </p>
        )}
        {balances.data?.map((b) => (
          <div key={b.leaveType} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{b.name}</span>
              <TypeBadge code={b.leaveType} />
            </div>
            <div className="text-3xl font-bold">{b.available}</div>
            <div className="text-sm text-muted">
              Credited {b.credited} · Used {b.used} · Pending {b.pending}
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-2 rounded-2xl bg-sidebar p-5 text-slate-300">
          <span className="text-sm font-semibold text-white">Next holiday</span>
          <span className="text-xl font-bold text-white">{next?.name ?? '—'}</span>
          <span className="text-sm">{next ? fmtDate(next.date) : 'No more holidays this year'}</span>
        </div>
      </section>

      <Card
        title="Recent applications"
        action={
          <Link to="/leaves" className="text-sm font-semibold text-brand">
            View all
          </Link>
        }
      >
        {requests.isLoading && <Loading />}
        {requests.data?.length === 0 && <p className="text-sm text-muted">No applications yet.</p>}
        <ul className="divide-y divide-line">
          {requests.data?.slice(0, 5).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <TypeBadge code={r.leaveType} />
              <span className="grow">{fmtRange(r.from, r.to)}</span>
              <span>{r.days} day(s)</span>
              <StatusBadge status={r.status} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
