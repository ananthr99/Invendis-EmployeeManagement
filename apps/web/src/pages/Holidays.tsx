import { useHolidays } from '../api/hooks';
import { Card, fmtDate, Loading, PageHeader, today } from '../components/ui';

export default function Holidays() {
  const { data, isLoading } = useHolidays();
  const todayIso = today();
  return (
    <>
      <PageHeader
        title={`Holidays ${new Date().getFullYear()}`}
        subtitle="Holidays for your location. Weekly off: as set on your profile."
      />
      <Card>
        {isLoading && <Loading />}
        <ul className="divide-y divide-line">
          {data?.map((h) => (
            <li
              key={h.id}
              className={`flex items-center gap-4 py-3 text-sm ${h.date < todayIso ? 'opacity-60' : ''}`}
            >
              <span className="w-32 font-semibold">{fmtDate(h.date)}</span>
              <span className="grow">{h.name}</span>
              <span className="text-muted">
                {h.locations.length ? `${h.locations.join(', ')} only` : 'All locations'}
              </span>
              {!h.appliesToMe && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">Not your location</span>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
