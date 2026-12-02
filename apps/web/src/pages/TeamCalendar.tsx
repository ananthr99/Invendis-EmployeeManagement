import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import {
  Card,
  ErrorText,
  fmtRange,
  Loading,
  PageHeader,
  StatusBadge,
  today,
  TypeBadge,
} from '../components/ui';

interface Entry {
  requestId: number;
  employeeName: string;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  status: string;
}

// TODO: replace the list with a month grid (see mock screens).
export default function TeamCalendar() {
  const [month, setMonth] = useState(today().slice(0, 7));
  const { data, isLoading, error } = useQuery({
    queryKey: ['calendar', month],
    queryFn: () => api<Entry[]>(`/calendar?month=${month}`),
  });
  return (
    <>
      <PageHeader
        title="Team calendar"
        actions={
          <input
            type="month"
            aria-label="Month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          />
        }
      />
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data?.length === 0 && <p className="text-sm text-muted">No leave this month.</p>}
        <ul className="divide-y divide-line">
          {data?.map((e) => (
            <li key={e.requestId} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="w-48 font-semibold">{e.employeeName}</span>
              <TypeBadge code={e.leaveType} />
              <span className="grow">{fmtRange(e.from, e.to)}</span>
              <StatusBadge status={e.status} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
