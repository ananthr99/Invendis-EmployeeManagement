// Spreadsheet import definitions shared by the web app (parsing, templates) and the API (validation).

export type ImportKind = 'employees' | 'holidays' | 'balances';

export interface ImportColumn {
  key: string;
  header: string;
  /** Other header spellings accepted (case, spaces and punctuation are ignored). */
  aliases?: string[];
  required?: boolean;
  example: string;
  help?: string;
}

export const IMPORT_COLUMNS: Record<ImportKind, ImportColumn[]> = {
  employees: [
    {
      key: 'id',
      header: 'Employee Code',
      aliases: ['code', 'emp code', 'employee id', 'emp id', 'emp no'],
      required: true,
      example: '1001',
    },
    {
      key: 'fullName',
      header: 'Full Name',
      aliases: ['name', 'employee name'],
      required: true,
      example: 'Priya Sharma',
    },
    {
      key: 'email',
      header: 'Work Email',
      aliases: ['email', 'email id', 'official email', 'mail'],
      required: true,
      example: 'priya.sharma@invendis.com',
    },
    { key: 'designation', header: 'Designation', aliases: ['title', 'role'], example: 'Firmware Engineer' },
    {
      key: 'department',
      header: 'Department',
      aliases: ['dept'],
      example: 'Firmware',
      help: 'Must match an existing department name',
    },
    {
      key: 'location',
      header: 'Location',
      aliases: ['work location', 'office'],
      example: 'R&D Centre',
      help: 'Must match an existing location name',
    },
    { key: 'gender', header: 'Gender', aliases: ['sex'], example: 'Female', help: 'Male, Female or Other' },
    {
      key: 'employmentStatus',
      header: 'Status',
      aliases: ['employment status', 'emp status'],
      required: true,
      example: 'Probation',
      help: 'Probation, Permanent or Exited',
    },
    {
      key: 'joinedOn',
      header: 'Joined On',
      aliases: ['date of joining', 'doj', 'joining date', 'joined'],
      required: true,
      example: '2026-06-01',
    },
    {
      key: 'confirmedOn',
      header: 'Confirmed On',
      aliases: ['confirmation date', 'date of confirmation', 'doc'],
      example: '',
    },
    {
      key: 'exitedOn',
      header: 'Exited On',
      aliases: ['exit date', 'last working day', 'lwd', 'relieving date'],
      example: '',
    },
    {
      key: 'managerId',
      header: 'Manager Code',
      aliases: ['reporting manager code', 'rm code', 'manager id', 'reports to'],
      example: '900',
      help: 'Employee code of the reporting manager',
    },
    { key: 'hodId', header: 'HOD Code', aliases: ['hod id', 'head of department code'], example: '902' },
    {
      key: 'weeklyOff',
      header: 'Weekly Off',
      aliases: ['weekly offs', 'week off'],
      example: 'Sun,Sat',
      help: 'Day names, e.g. Sun,Sat. Blank = Sun,Sat',
    },
  ],
  holidays: [
    { key: 'date', header: 'Date', aliases: ['holiday date'], required: true, example: '2027-01-01' },
    {
      key: 'name',
      header: 'Holiday',
      aliases: ['name', 'holiday name', 'occasion'],
      required: true,
      example: 'New Year',
    },
    {
      key: 'locations',
      header: 'Locations',
      aliases: ['location', 'applies to'],
      example: '',
      help: 'Blank = all locations, or names separated by commas',
    },
  ],
  balances: [
    {
      key: 'id',
      header: 'Employee Code',
      aliases: ['code', 'emp code', 'employee id', 'emp id'],
      required: true,
      example: '751',
    },
    {
      key: 'leaveType',
      header: 'Leave Type',
      aliases: ['type', 'leave'],
      required: true,
      example: 'PL',
      help: 'Code (CL, PL, ...) or name',
    },
    {
      key: 'days',
      header: 'Days',
      aliases: ['balance', 'opening balance', 'opening'],
      required: true,
      example: '6.5',
    },
    {
      key: 'note',
      header: 'Note',
      aliases: ['remarks', 'comment'],
      example: 'Opening balance from old portal',
    },
  ],
};

export const MAX_IMPORT_ROWS = 2000;

export interface ImportRowError {
  /** Spreadsheet row number (header is row 1). */
  row: number;
  column?: string;
  message: string;
}

export interface ImportResult {
  dryRun: boolean;
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  errors: ImportRowError[];
}

export const normHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Maps spreadsheet rows (keyed by whatever headers the file has) to our column keys, as trimmed strings.
 * Returns which required columns are missing and which headers were not recognised.
 */
export function mapRows(kind: ImportKind, raw: Record<string, unknown>[]) {
  const cols = IMPORT_COLUMNS[kind];
  const byHeader = new Map<string, string>();
  for (const c of cols) for (const h of [c.header, ...(c.aliases ?? [])]) byHeader.set(normHeader(h), c.key);
  const headers = [...new Set(raw.flatMap((r) => Object.keys(r)))];
  const used = new Map(headers.map((h) => [h, byHeader.get(normHeader(h))]));
  const keys = new Set(used.values());
  const missing = cols.filter((c) => c.required && !keys.has(c.key)).map((c) => c.header);
  const unknown = headers.filter((h) => !used.get(h) && !h.startsWith('__EMPTY'));
  const rows = raw.map((r) => {
    const out: Record<string, string> = {};
    for (const [h, v] of Object.entries(r)) {
      const k = used.get(h);
      if (k) out[k] = v === null || v === undefined ? '' : String(v).trim();
    }
    return out;
  });
  // Drop fully blank lines (common at the end of sheets).
  return { rows: rows.filter((r) => Object.values(r).some((v) => v !== '')), missing, unknown };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Accepts the date formats HR spreadsheets actually contain and returns YYYY-MM-DD, or null if invalid:
 * 2026-04-13, 13-04-2026, 13/04/2026, 13.04.2026, 13-Apr-2026, 13 Apr 2026, and Excel serial numbers.
 * Day-first, as used in India.
 */
export function normalizeDate(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let r: RegExpMatchArray | null;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+r[1]!, +r[2]!, +r[3]!];
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [d, m, y] = [+r[1]!, +r[2]!, +r[3]!];
  else if ((r = s.match(/^(\d{1,2})[- ]([A-Za-z]{3,9})[- ,]+(\d{4})$/))) {
    const mi = MONTHS.indexOf(r[2]!.slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [d, m, y] = [+r[1]!, mi + 1, +r[3]!];
  } else if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel serial date (days since 1899-12-30); a fraction is the time of day.
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000);
    return dt.toISOString().slice(0, 10);
  } else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "Sat, Sun" / "Saturday Sunday" / "0,6" → "0,6". Blank → "0,6". Null if a part isn't a day. */
export function parseWeeklyOff(v: string): string | null {
  const parts = v
    .split(/[,;/& ]+|\band\b/i)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return '0,6';
  const days = new Set<number>();
  for (const p of parts) {
    if (/^[0-6]$/.test(p)) days.add(Number(p));
    else {
      const i = DAY_NAMES.indexOf(p.slice(0, 3));
      if (i < 0) return null;
      days.add(i);
    }
  }
  return [...days].sort().join(',');
}

/** Values for export / templates: "0,6" → "Sun,Sat". */
export const weeklyOffNames = (v: string) =>
  v
    .split(',')
    .map((d) => DAY_NAMES[Number(d)]!)
    .map((d) => d[0]!.toUpperCase() + d.slice(1))
    .join(',');
