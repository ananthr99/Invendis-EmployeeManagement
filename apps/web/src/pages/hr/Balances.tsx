import { useCallback, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { ledgerEntrySchema, type LedgerEntry, type LedgerEntryInput } from '@portal/shared';
import { useAddLedgerEntry, useBalanceTable, useEmployeeLedger, useLookups } from '../../api/hooks';
import { ImportDrawer } from '../../components/ImportDrawer';
import { downloadSheet } from '../../lib/excel';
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
  TypeBadge,
} from '../../components/ui';

const ENTRY_LABEL: Record<LedgerEntry['entryType'], string> = {
  opening: 'Opening balance',
  credit: 'Credit',
  debit: 'Leave taken',
  adjustment: 'Adjustment',
  carry_forward: 'Carried forward',
  lapse: 'Lapsed',
  reversal: 'Leave cancelled',
};

const signed = (d: number) => (d > 0 ? `+${d}` : String(d));

function AddEntry({ employeeId, year, gender }: { employeeId: number; year: number; gender: string | null }) {
  const types = (useLookups().data?.leaveTypes ?? []).filter((t) => !t.genderOnly || t.genderOnly === gender);
  const add = useAddLedgerEntry();
  const [done, setDone] = useState<string | null>(null);
  const { register, handleSubmit, formState, reset } = useForm<
    z.input<typeof ledgerEntrySchema>,
    unknown,
    LedgerEntryInput
  >({
    resolver: zodResolver(ledgerEntrySchema),
    defaultValues: { employeeId, year, leaveType: 'CL', entryType: 'adjustment', note: '' },
  });
  const onSubmit = handleSubmit(async (v) => {
    setDone(null);
    try {
      await add.mutateAsync(v);
      setDone(`${signed(v.days)} ${v.leaveType} recorded.`);
      reset({ employeeId, year, leaveType: v.leaveType, entryType: v.entryType, note: '' });
    } catch {
      /* shown below */
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-xl bg-slate-50 p-4">
      <h3 className="font-semibold">Add a ledger entry</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Leave type" error={formState.errors.leaveType?.message}>
          <select {...register('leaveType')} className={fieldClass}>
            {types.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Kind" error={formState.errors.entryType?.message}>
          <select {...register('entryType')} className={fieldClass}>
            <option value="adjustment">Adjustment (±)</option>
            <option value="credit">Credit</option>
            <option value="opening">Opening balance</option>
          </select>
        </Field>
        <Field label="Days" hint="Negative to deduct, e.g. -1.5" error={formState.errors.days?.message}>
          <input
            {...register('days', { setValueAs: (v) => (v === '' ? NaN : Number(v)) })}
            inputMode="decimal"
            className={fieldClass}
          />
        </Field>
      </div>
      <Field label="Reason" hint="Visible to HR in the ledger" error={formState.errors.note?.message}>
        <input
          {...register('note')}
          placeholder="e.g. Opening balance from old portal"
          className={fieldClass}
        />
      </Field>
      {add.error && <ErrorText error={add.error} />}
      {done && <SuccessText>{done}</SuccessText>}
      <div>
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Saving…' : 'Add entry'}
        </Button>
      </div>
    </form>
  );
}

function LedgerDrawer({
  employeeId,
  year,
  onClose,
}: {
  employeeId: number;
  year: number;
  onClose: () => void;
}) {
  const { data, isLoading, error } = useEmployeeLedger(employeeId, year);
  return (
    <Drawer title={data ? `${data.fullName} · ${year}` : 'Leave ledger'} onClose={onClose}>
      {isLoading && <Loading />}
      {error && <ErrorText error={error} />}
      {data && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {data.balances.length === 0 && (
              <p className="col-span-full text-sm text-muted">Nothing credited for {year} yet.</p>
            )}
            {data.balances.map((b) => (
              <div key={b.leaveType} className="rounded-xl border border-line p-3">
                <div className="flex items-center justify-between text-xs text-muted">
                  {b.name} <TypeBadge code={b.leaveType} />
                </div>
                <div className="mt-1 text-2xl font-bold">{b.available}</div>
                <div className="text-xs text-muted">
                  of {b.credited} · used {b.used}
                  {b.pending ? ` · pending ${b.pending}` : ''}
                </div>
              </div>
            ))}
          </div>
          <AddEntry employeeId={employeeId} year={year} gender={data.gender} />
          <section>
            <h3 className="mb-2 font-semibold">History</h3>
            {data.entries.length === 0 && <p className="text-sm text-muted">No entries.</p>}
            <ul className="divide-y divide-line text-sm">
              {data.entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                  <span className="w-24 text-muted">{fmtDate(e.entryDate)}</span>
                  <TypeBadge code={e.leaveType} />
                  <span className="w-32">{ENTRY_LABEL[e.entryType]}</span>
                  <span
                    className={cx(
                      'w-12 text-right font-semibold',
                      e.days < 0 ? 'text-red-700' : 'text-emerald-700',
                    )}
                  >
                    {signed(e.days)}
                  </span>
                  <span className="min-w-0 grow truncate text-slate-600">
                    {e.note}
                    {e.requestId ? ` (request #${e.requestId})` : ''}
                  </span>
                  <span className="text-xs text-muted">{e.createdByName}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Drawer>
  );
}

export default function Balances() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const types = useLookups().data?.leaveTypes ?? [];
  const { data, isLoading, error } = useBalanceTable(year, search.trim());
  const close = useCallback(() => setOpen(null), []);

  return (
    <>
      <PageHeader
        title="Leave balances"
        subtitle="Available days per employee. Open someone to see their ledger or record a correction."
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
            <Button
              variant="secondary"
              disabled={!data?.length}
              onClick={() =>
                void downloadSheet(`leave-balances-${year}.xlsx`, [
                  {
                    name: `Balances ${year}`,
                    rows: (data ?? []).map((r) => ({
                      'Employee Code': r.employeeId,
                      Name: r.fullName,
                      Department: r.department ?? '',
                      ...Object.fromEntries(
                        types.flatMap((t) => {
                          const b = r.balances[t.code];
                          return [
                            [`${t.code} available`, b?.available ?? ''],
                            [`${t.code} used`, b?.used ?? ''],
                            [`${t.code} pending`, b?.pending ?? ''],
                          ];
                        }),
                      ),
                    })),
                  },
                ])
              }
            >
              Export
            </Button>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              Import opening balances
            </Button>
          </>
        }
      />
      {flash && <SuccessText>{flash}</SuccessText>}
      <input
        type="search"
        aria-label="Search employees"
        placeholder="Search name, code or email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className={cx(fieldClass, 'max-w-md')}
      />
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data?.length === 0 && <p className="text-sm text-muted">No employees match.</p>}
        {!!data?.length && (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-muted uppercase">
                <tr>
                  <th className="px-5 py-2 font-semibold">Employee</th>
                  {types.map((t) => (
                    <th key={t.code} className="px-3 py-2 text-right font-semibold" title={t.name}>
                      {t.code}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold">{r.fullName}</div>
                      <div className="text-xs text-muted">
                        {r.employeeId}
                        {r.department ? ` · ${r.department}` : ''}
                      </div>
                    </td>
                    {types.map((t) => {
                      const b = r.balances[t.code];
                      return (
                        <td key={t.code} className="px-3 py-3 text-right tabular-nums">
                          {b ? (
                            <>
                              <span className={cx('font-semibold', b.available < 0 && 'text-red-700')}>
                                {b.available}
                              </span>
                              <span className="block text-xs text-muted">
                                used {b.used}
                                {b.pending ? ` · ${b.pending} pending` : ''}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-5 py-3 text-right">
                      <Button
                        variant="ghost"
                        className="h-9"
                        aria-label={`Open ledger for ${r.fullName}`}
                        onClick={() => setOpen(r.employeeId)}
                      >
                        Ledger
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {importing && (
        <ImportDrawer
          kind="balances"
          title={`Import opening balances for ${year}`}
          year={year}
          intro={`Records each row as an opening balance for ${year} (e.g. when moving from the old portal). Anyone who already has an opening balance for that leave type and year is refused, so a file can't be counted twice.`}
          onClose={() => setImporting(false)}
          onDone={(m) => {
            setImporting(false);
            setFlash(m);
          }}
        />
      )}
      {open !== null && (
        <LedgerDrawer key={`${open}-${year}`} employeeId={open} year={year} onClose={close} />
      )}
    </>
  );
}
