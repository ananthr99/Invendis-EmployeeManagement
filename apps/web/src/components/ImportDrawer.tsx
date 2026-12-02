import { useState } from 'react';
import { mapRows, type ImportKind, type ImportResult } from '@portal/shared';
import { useImport } from '../api/hooks';
import { downloadTemplate, readSheet } from '../lib/excel';
import { Button, Drawer, ErrorText, Loading, SuccessText } from './ui';

const NOUN: Record<ImportKind, string> = {
  employees: 'employees',
  holidays: 'holidays',
  balances: 'opening balances',
};

/**
 * Import flow: download template → choose file → automatic dry run (every row checked, nothing saved)
 * → fix and re-upload, or confirm. All-or-nothing on the server.
 */
export function ImportDrawer({
  kind,
  title,
  year,
  intro,
  onClose,
  onDone,
}: {
  kind: ImportKind;
  title: string;
  year?: number;
  intro: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const run = useImport(kind);
  const [file, setFile] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [reading, setReading] = useState(false);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setFile(f.name);
    setRows(null);
    setCheck(null);
    setProblem(null);
    setReading(true);
    try {
      const mapped = mapRows(kind, await readSheet(f));
      if (mapped.missing.length) {
        setProblem(
          `Missing column(s): ${mapped.missing.join(', ')}. Download the template to see the expected headers.`,
        );
        return;
      }
      if (mapped.rows.length === 0) {
        setProblem('The first sheet has no data rows.');
        return;
      }
      setRows(mapped.rows);
      setCheck(await run.mutateAsync({ rows: mapped.rows, dryRun: true, year }));
    } catch (e) {
      setProblem(
        e instanceof Error ? e.message : 'Could not read that file. Save it as .xlsx or .csv and try again.',
      );
    } finally {
      setReading(false);
    }
  };

  const confirm = async () => {
    if (!rows) return;
    try {
      const r = await run.mutateAsync({ rows, dryRun: false, year });
      const parts = [
        r.created && `${r.created} added`,
        r.updated && `${r.updated} updated`,
        r.unchanged && `${r.unchanged} already present`,
      ].filter(Boolean);
      onDone(`Imported ${NOUN[kind]} from ${file}: ${parts.join(', ')}.`);
    } catch {
      /* run.error is shown */
    }
  };

  const ready = check && check.errors.length === 0 && check.created + check.updated > 0;
  return (
    <Drawer
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void confirm()} disabled={!ready || run.isPending}>
            {run.isPending && !reading
              ? 'Importing…'
              : ready
                ? `Import ${check.created + check.updated} ${NOUN[kind]}`
                : 'Import'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 text-sm">
        <p className="text-slate-700">{intro}</p>
        <ol className="flex flex-col gap-4">
          <li className="flex flex-col gap-2">
            <b>1. Get the template</b>
            <div>
              <Button variant="secondary" onClick={() => void downloadTemplate(kind)}>
                Download template (.xlsx)
              </Button>
            </div>
            <span className="text-xs text-muted">
              Column names are flexible (e.g. “DOJ” works for Joined On). Dates like 13-04-2026 or 2026-04-13
              are fine.
            </span>
          </li>
          <li className="flex flex-col gap-2">
            <b>2. Choose your file</b>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              aria-label="Spreadsheet file"
              onChange={(e) => void pick(e.target.files?.[0])}
              className="text-sm file:mr-3 file:h-10 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-4 file:font-semibold hover:file:bg-slate-50"
            />
            <span className="text-xs text-muted">
              Only the first sheet is read. Nothing is saved until you confirm.
            </span>
          </li>
        </ol>

        {reading && <Loading />}
        {problem && <ErrorText error={new Error(problem)} />}
        {run.error && !reading && <ErrorText error={run.error} />}

        {check && check.errors.length > 0 && (
          <section className="flex flex-col gap-2">
            <p className="rounded-lg bg-red-50 px-4 py-3 text-red-800">
              <b>
                {check.errors.length}
                {check.errors.length === 200 ? '+' : ''} problem(s) in {file}.
              </b>{' '}
              Nothing was imported. Fix these rows and choose the file again.
            </p>
            <div className="max-h-96 overflow-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-muted uppercase">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Column</th>
                    <th className="px-3 py-2">Problem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {check.errors.map((e, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 font-semibold">{e.row}</td>
                      <td className="px-3 py-2">{e.column ?? '—'}</td>
                      <td className="px-3 py-2">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {check && check.errors.length === 0 && (
          <SuccessText>
            <b>{file} looks good.</b> {check.total} row(s): {check.created} new
            {check.updated ? `, ${check.updated} to update` : ''}
            {check.unchanged ? `, ${check.unchanged} already present (skipped)` : ''}.
            {ready ? ' Press Import to save.' : ' Nothing new to import.'}
          </SuccessText>
        )}
      </div>
    </Drawer>
  );
}
