import { useCallback, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { holidaySchema, type HolidayAdminRow, type HolidayInput } from '@portal/shared';
import { useDeleteHoliday, useHolidayAdmin, useLookups, useSaveHoliday } from '../../api/hooks';
import { ImportDrawer } from '../../components/ImportDrawer';
import {
  Button,
  Card,
  cx,
  Drawer,
  ErrorText,
  Field,
  fieldClass,
  fmtDate,
  Loading,
  PageHeader,
  SuccessText,
  today,
} from '../../components/ui';

const weekday = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

function HolidayDrawer({
  holiday,
  year,
  onClose,
  onSaved,
}: {
  holiday: HolidayAdminRow | null;
  year: number;
  onClose: () => void;
  onSaved: (m: string) => void;
}) {
  const locations = useLookups().data?.locations ?? [];
  const save = useSaveHoliday();
  const { register, handleSubmit, control, formState } = useForm<
    z.input<typeof holidaySchema>,
    unknown,
    HolidayInput
  >({
    resolver: zodResolver(holidaySchema),
    defaultValues: holiday ?? {
      date: today().startsWith(String(year)) ? today() : `${year}-01-01`,
      name: '',
      locationIds: [],
    },
  });
  const onSubmit = handleSubmit(async (data) => {
    try {
      await save.mutateAsync({ id: holiday?.id ?? null, data });
      onSaved(`${data.name} (${fmtDate(data.date)}) ${holiday ? 'updated' : 'added'}.`);
    } catch {
      /* shown below */
    }
  });

  return (
    <Drawer
      title={holiday ? `Edit ${holiday.name}` : 'Add holiday'}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form="holiday-form" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? 'Saving…' : holiday ? 'Save changes' : 'Add holiday'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form id="holiday-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <Field label="Date" error={formState.errors.date?.message}>
          <input type="date" {...register('date')} className={fieldClass} />
        </Field>
        <Field label="Name" error={formState.errors.name?.message}>
          <input {...register('name')} placeholder="e.g. Deepavali" className={fieldClass} />
        </Field>
        <Controller
          control={control}
          name="locationIds"
          render={({ field }) => {
            const ids = field.value ?? [];
            const all = ids.length === 0;
            return (
              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="mb-1.5 font-semibold text-slate-800">Applies to</legend>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    className="accent-brand"
                    checked={all}
                    onChange={() => field.onChange([])}
                  />
                  All locations
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    className="accent-brand"
                    checked={!all}
                    onChange={() => locations[0] && field.onChange([locations[0].id])}
                  />
                  Only some locations
                </label>
                {!all && (
                  <div className="ml-6 flex flex-col gap-1.5">
                    {locations.map((l) => (
                      <label key={l.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand"
                          checked={ids.includes(l.id)}
                          onChange={(e) => {
                            const next = e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id);
                            if (next.length) field.onChange(next); // at least one, else it means "all"
                          }}
                        />
                        {l.name}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            );
          }}
        />
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted">
          Changes apply to new leave requests. Requests already submitted keep the day count they were
          approved with.
        </p>
        {save.error && <ErrorText error={save.error} />}
      </form>
    </Drawer>
  );
}

export default function HolidayAdmin() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [editing, setEditing] = useState<HolidayAdminRow | 'new' | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading, error } = useHolidayAdmin(year);
  const locations = useLookups().data?.locations ?? [];
  const remove = useDeleteHoliday();
  const locName = (id: number) => locations.find((l) => l.id === id)?.name ?? `#${id}`;

  const close = useCallback(() => setEditing(null), []);
  const saved = useCallback((m: string) => {
    setEditing(null);
    setFlash(m);
  }, []);
  const del = (h: HolidayAdminRow) => {
    if (!window.confirm(`Delete ${h.name} on ${fmtDate(h.date)}? Employees will no longer see it.`)) return;
    remove.mutate(h.id, { onSuccess: () => setFlash(`${h.name} deleted.`) });
  };

  return (
    <>
      <PageHeader
        title="Holiday calendar"
        subtitle="Holidays shown to employees and skipped when counting leave days"
        actions={
          <>
            <select
              aria-label="Year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              Import
            </Button>
            <Button
              onClick={() => {
                setFlash(null);
                setEditing('new');
              }}
            >
              + Add holiday
            </Button>
          </>
        }
      />
      {flash && <SuccessText>{flash}</SuccessText>}
      {remove.error && <ErrorText error={remove.error} />}
      <Card title={`${year}${data ? ` · ${data.length} holidays` : ''}`}>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data?.length === 0 && (
          <p className="text-sm text-muted">
            No holidays for {year} yet. Use “Add holiday” to start the calendar.
          </p>
        )}
        <ul className="divide-y divide-line">
          {data?.map((h) => (
            <li
              key={h.id}
              className={cx(
                'flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm',
                h.date < today() && 'opacity-60',
              )}
            >
              <span className="w-28 font-semibold">{fmtDate(h.date)}</span>
              <span className="w-24 text-muted">{weekday(h.date)}</span>
              <span className="grow font-semibold">{h.name}</span>
              <span
                className={cx(
                  'rounded-full px-2.5 py-1 text-xs',
                  h.locationIds.length ? 'bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-700',
                )}
              >
                {h.locationIds.length ? h.locationIds.map(locName).join(', ') : 'All locations'}
              </span>
              <span className="flex gap-1">
                <Button
                  variant="ghost"
                  className="h-9"
                  aria-label={`Edit ${h.name}`}
                  onClick={() => setEditing(h)}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  className="h-9 text-red-700 hover:bg-red-50"
                  aria-label={`Delete ${h.name}`}
                  disabled={remove.isPending}
                  onClick={() => del(h)}
                >
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
      {importing && (
        <ImportDrawer
          kind="holidays"
          title="Import holidays"
          intro="Add a whole year's holidays at once. Holidays already in the calendar (same date and name) are skipped."
          onClose={() => setImporting(false)}
          onDone={(m) => {
            setImporting(false);
            setFlash(m);
          }}
        />
      )}
      {editing && (
        <HolidayDrawer
          key={editing === 'new' ? 'new' : editing.id}
          holiday={editing === 'new' ? null : editing}
          year={year}
          onClose={close}
          onSaved={saved}
        />
      )}
    </>
  );
}
