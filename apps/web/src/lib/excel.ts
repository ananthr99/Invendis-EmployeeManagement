// Spreadsheet read/write with SheetJS, loaded only when someone imports or exports (keeps it out of the
// main bundle). Dates come back as Excel serial numbers and are normalised by the shared import rules.
import { IMPORT_COLUMNS, type ImportKind } from '@portal/shared';

const xlsx = () => import('xlsx');

/** First sheet of an .xlsx/.xls/.csv file as objects keyed by the header row. */
export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const XLSX = await xlsx();
  // raw: keep CSV text as typed (no US-style date guessing); date cells stay as serial numbers.
  const wb = XLSX.read(await file.arrayBuffer(), { raw: true });
  const ws = wb.Sheets[wb.SheetNames[0] ?? ''];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { raw: true, defval: '' });
}

/** Downloads rows as an .xlsx file with sensible column widths. */
export async function downloadSheet(
  filename: string,
  sheets: { name: string; rows: Record<string, unknown>[]; headers?: string[] }[],
): Promise<void> {
  const XLSX = await xlsx();
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const headers = s.headers ?? Object.keys(s.rows[0] ?? {});
    const ws = XLSX.utils.json_to_sheet(s.rows, { header: headers });
    ws['!cols'] = headers.map((h) => ({
      wch: Math.min(60, Math.max(h.length, ...s.rows.map((r) => String(r[h] ?? '').length)) + 2),
    }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

/** Template: the columns with one example row, plus a sheet explaining each column. */
export function downloadTemplate(kind: ImportKind) {
  const cols = IMPORT_COLUMNS[kind];
  return downloadSheet(`${kind}-import-template.xlsx`, [
    {
      name: 'Data',
      headers: cols.map((c) => c.header),
      rows: [Object.fromEntries(cols.map((c) => [c.header, c.example]))],
    },
    {
      name: 'How to fill',
      rows: cols.map((c) => ({
        Column: c.header,
        Required: c.required ? 'Yes' : '',
        'Also accepted as': (c.aliases ?? []).join(', '),
        Notes: c.help ?? '',
      })),
    },
  ]);
}
