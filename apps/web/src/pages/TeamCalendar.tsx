import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { can, type TeamCalendar as Calendar } from '@portal/shared';
import { api } from '../api/client';
import { useMe } from '../api/hooks';
import { Button, Card, cx, ErrorText, Loading, PageHeader, today } from '../components/ui';

/** Solid colour per leave type (approved). Pending uses the same colour, hatched. */
const TYPE_COLOR: Record<string, string> = {
  CL: '#3b82f6',
  PL: '#10b981',
  ML: '#ec4899',
  MAT: '#8b5cf6',
};
const colorOf = (t: string) => TYPE_COLOR[t] ?? '#64748b';

const pad = (n: number) => String(n).padStart(2, '0');
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
};
const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

interface Day {
  iso: string;
  n: number;
  dow: number;
}
function daysOf(ym: string): Day[] {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const iso = `${ym}-${pad(i + 1)}`;
    return { iso, n: i + 1, dow: new Date(`${iso}T00:00:00Z`).getUTCDay() };
  });
}

type Cell =
  | { kind: 'leave'; type: string; status: 'pending' | 'approved'; half: 'am' | 'pm' | null }
  | { kind: 'holiday'; name: string }
  | { kind: 'off' }
  | { kind: 'work' };

function cellStyle(c: Cell): React.CSSProperties | undefined {
  if (c.kind !== 'leave') return undefined;
  const col = colorOf(c.type);
  const fill =
    c.status === 'approved' ? col : `repeating-linear-gradient(135deg, ${col} 0 3px, ${col}55 3px 7px)`;
  if (!c.half) return { background: fill };
  // Half day: fill the morning (left) or afternoon (right) half.
  const side = c.half === 'am' ? 'to right' : 'to left';
  return {
    background: `linear-gradient(${side}, ${c.status === 'approved' ? col : col + '99'} 50%, transparent 50%)`,
  };
}

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function TeamCalendar() {
  const me = useMe().data!;
  const canSeeAll = can(me.roles, 'calendar:all');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [scope, setScope] = useState<'team' | 'all'>(canSeeAll ? 'all' : 'team');
  const { data, isLoading, error } = useQuery({
    queryKey: ['calendar', month, scope],
    queryFn: () => api<Calendar>(`/calendar?month=${month}&scope=${scope}`),
    placeholderData: (prev) => prev,
  });
  const days = useMemo(() => daysOf(month), [month]);
  const todayIso = today();

  const grid = useMemo(() => {
    if (!data) return [];
    return data.members.map((m) => {
      const off = new Set(m.weeklyOff.split(',').map(Number));
      const mine = data.entries.filter((e) => e.employeeId === m.id);
      const cells = days.map((d): Cell => {
        const leave = mine.find((e) => e.from <= d.iso && e.to >= d.iso);
        const holiday = data.holidays.find(
          (h) =>
            h.date === d.iso &&
            (h.locationIds.length === 0 || (m.locationId !== null && h.locationIds.includes(m.locationId))),
        );
        if (holiday) return { kind: 'holiday', name: holiday.name };
        if (off.has(d.dow)) return { kind: 'off' };
        if (leave) {
          const half =
            d.iso === leave.from && leave.fromHalf === 'second'
              ? 'pm'
              : d.iso === leave.to && leave.toHalf === 'first'
                ? 'am'
                : null;
          return { kind: 'leave', type: leave.leaveType, status: leave.status, half };
        }
        return { kind: 'work' };
      });
      return { member: m, cells };
    });
  }, [data, days]);

  const outToday = grid.filter((r) => {
    const i = days.findIndex((d) => d.iso === todayIso);
    return i >= 0 && r.cells[i]?.kind === 'leave';
  });
  const typesShown = [...new Set(data?.entries.map((e) => e.leaveType) ?? [])];

  return (
    <>
      <PageHeader
        title="Team calendar"
        subtitle={
          scope === 'all'
            ? 'Everyone with leave this month'
            : 'Your team: direct reports and people you are HOD of'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canSeeAll && (
              <div role="tablist" className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
                {(['team', 'all'] as const).map((s) => (
                  <button
                    key={s}
                    role="tab"
                    aria-selected={scope === s}
                    onClick={() => setScope(s)}
                    className={cx(
                      'rounded-md px-3 py-2',
                      scope === s ? 'bg-white font-semibold shadow-sm' : 'text-slate-600',
                    )}
                  >
                    {s === 'team' ? 'My team' : 'Everyone'}
                  </button>
                ))}
              </div>
            )}
            <Button
              variant="secondary"
              aria-label="Previous month"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              ‹
            </Button>
            <span className="min-w-36 text-center font-semibold">{monthLabel(month)}</span>
            <Button
              variant="secondary"
              aria-label="Next month"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              ›
            </Button>
            {month !== todayIso.slice(0, 7) && (
              <Button variant="ghost" onClick={() => setMonth(todayIso.slice(0, 7))}>
                Today
              </Button>
            )}
          </div>
        }
      />

      {month === todayIso.slice(0, 7) && data && (
        <p className="text-sm text-slate-700">
          {outToday.length === 0
            ? 'Everyone is in today.'
            : `Out today: ${outToday.map((r) => r.member.fullName).join(', ')}`}
        </p>
      )}

      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data && grid.length === 0 && (
          <p className="text-sm text-muted">
            {scope === 'all' ? 'No leave this month.' : 'No one reports to you yet.'}
          </p>
        )}
        {grid.length > 0 && (
          <div className="-mx-5 overflow-x-auto">
            <table
              className="w-full border-separate border-spacing-0 text-xs"
              aria-label={`Leave in ${monthLabel(month)}`}
            >
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 min-w-44 bg-white px-5 py-2 text-left text-xs font-semibold text-muted uppercase">
                    Employee
                  </th>
                  {days.map((d) => (
                    <th
                      key={d.iso}
                      scope="col"
                      className={cx(
                        'min-w-7 py-1 text-center font-semibold',
                        d.iso === todayIso ? 'rounded-t-md bg-brand text-white' : 'text-muted',
                      )}
                    >
                      <div className="text-[10px] font-normal">{DOW[d.dow]}</div>
                      {d.n}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map(({ member, cells }) => (
                  <tr key={member.id}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-t border-line bg-white px-5 py-2 text-left font-normal"
                    >
                      <div className="truncate text-sm font-semibold">{member.fullName}</div>
                      <div className="truncate text-muted">{member.designation}</div>
                    </th>
                    {cells.map((c, i) => {
                      const d = days[i]!;
                      const label =
                        c.kind === 'leave'
                          ? `${c.type} ${c.status}${c.half ? (c.half === 'am' ? ', first half' : ', second half') : ''}`
                          : c.kind === 'holiday'
                            ? `Holiday: ${c.name}`
                            : c.kind === 'off'
                              ? 'Weekly off'
                              : 'Working';
                      return (
                        <td
                          key={d.iso}
                          title={`${member.fullName} · ${d.n} ${monthLabel(month)} · ${label}`}
                          aria-label={c.kind === 'work' ? undefined : `${d.n}: ${label}`}
                          className={cx(
                            'h-11 border-t border-l border-line p-0.5',
                            d.iso === todayIso && 'bg-brand-soft',
                          )}
                        >
                          <div
                            className={cx(
                              'h-full w-full rounded',
                              c.kind === 'off' && 'bg-slate-100',
                              c.kind === 'holiday' && 'bg-amber-100',
                            )}
                            style={cellStyle(c)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
          {(typesShown.length ? typesShown : Object.keys(TYPE_COLOR)).map((t) => (
            <span key={t} className="flex items-center gap-1.5">
              <span className="h-3 w-5 rounded" style={{ background: colorOf(t) }} /> {t}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <span
              className="h-3 w-5 rounded"
              style={{ background: 'repeating-linear-gradient(135deg,#64748b 0 3px,#64748b55 3px 7px)' }}
            />
            Pending
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-5 rounded bg-amber-100" /> Holiday
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-5 rounded bg-slate-100" /> Weekly off
          </span>
        </div>
      </Card>
    </>
  );
}
