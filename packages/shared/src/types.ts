import type { NavItem, Role } from './roles';
import type { EmployeeUpsert } from './schemas';

export interface Me {
  employee: {
    id: number;
    email: string;
    fullName: string;
    designation: string | null;
    department: string | null;
    location: string | null;
    employmentStatus: 'probation' | 'permanent' | 'exited';
    joinedOn: string;
    managerName: string | null;
    hodName: string | null;
    mobile: string | null;
    personalEmail: string | null;
    emergencyName: string | null;
    emergencyPhone: string | null;
    address: string | null;
    bloodGroup: string | null;
  };
  roles: Role[];
  nav: NavItem[];
  /** How this session signed in. */
  authMethod: AuthMethod;
  /** Whether the employee has set a portal password (for email sign-in). */
  hasPassword: boolean;
}

export type AuthMethod = 'microsoft' | 'password' | 'dev';

export interface ForgotPasswordResult {
  message: string;
  /** Local development only: the link that would have been emailed. */
  devLink?: string;
}

export interface Balance {
  leaveType: string;
  name: string;
  credited: number;
  used: number;
  pending: number;
  available: number;
}

export interface LeaveTypeInfo {
  code: string;
  name: string;
  description: string | null;
  halfDay: boolean;
}

export interface RequestStep {
  seq: number;
  role: 'RM' | 'HOD' | 'HR' | 'MGMT';
  approverName: string | null;
  status: 'waiting' | 'pending' | 'approved' | 'rejected' | 'skipped';
  actedByName: string | null;
  actedAt: string | null;
  comment: string | null;
  isOverride: boolean;
}

export interface LeaveRequest {
  id: number;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'cancelled';
  createdAt: string;
  steps: RequestStep[];
}

export interface PreviewResult {
  days: number;
  breakdown: { date: string; kind: string; value: number }[];
  availableBefore: number | null;
  availableAfter: number | null;
  route: { role: string; approverName: string | null }[];
  issues: { code: string; severity: 'block' | 'warn'; message: string }[];
}

export interface QueueItem {
  stepId: number;
  requestId: number;
  stepRole: string;
  employeeId: number;
  employeeName: string;
  designation: string | null;
  department: string | null;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  reason: string;
  createdAt: string;
  isMine: boolean;
}

export interface Holiday {
  id: number;
  date: string;
  name: string;
  locations: string[]; // empty = all
  appliesToMe: boolean;
}

export interface EmployeeListItem {
  id: number;
  email: string;
  fullName: string;
  designation: string | null;
  department: string | null;
  location: string | null;
  employmentStatus: 'probation' | 'permanent' | 'exited';
  managerName: string | null;
  hodName: string | null;
  /** Comma-separated derived + assigned roles other than employee, e.g. "manager,hr". */
  roles: string | null;
}

/** Everything the HR edit drawer needs. */
export interface EmployeeDetail extends EmployeeUpsert {
  hasPassword: boolean;
}

export interface Lookups {
  departments: { id: number; name: string }[];
  locations: { id: number; name: string }[];
  leaveTypes: { code: string; name: string; genderOnly: 'male' | 'female' | null; allowNegative: boolean }[];
}

/** One row of the HR balances table: an employee and their balance per leave type. */
export interface BalanceRow {
  employeeId: number;
  fullName: string;
  department: string | null;
  balances: Record<string, { credited: number; used: number; pending: number; available: number }>;
}

export interface LedgerEntry {
  id: number;
  leaveType: string;
  entryDate: string;
  entryType: 'opening' | 'credit' | 'debit' | 'adjustment' | 'carry_forward' | 'lapse' | 'reversal';
  days: number;
  requestId: number | null;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface EmployeeLedger {
  employeeId: number;
  fullName: string;
  gender: 'male' | 'female' | 'other' | null;
  balances: Balance[];
  entries: LedgerEntry[];
}

/** Holiday as HR edits it. locationIds empty = applies to all locations. */
export interface HolidayAdminRow {
  id: number;
  date: string;
  name: string;
  locationIds: number[];
}

export interface TeamCalendar {
  month: string; // YYYY-MM
  scope: 'team' | 'all';
  members: {
    id: number;
    fullName: string;
    designation: string | null;
    weeklyOff: string;
    locationId: number | null;
  }[];
  entries: {
    requestId: number;
    employeeId: number;
    leaveType: string;
    from: string;
    to: string;
    fromHalf: 'full' | 'second';
    toHalf: 'full' | 'first';
    days: number;
    status: 'pending' | 'approved';
  }[];
  /** locationIds empty = all locations */
  holidays: { date: string; name: string; locationIds: number[] }[];
}

/** One employee's year-end movement (preview and result). */
export interface YearEndLine {
  employeeId: number;
  fullName: string;
  onProbation: boolean;
  clClosing: number;
  clLapse: number;
  clOpening: number;
  plClosing: number;
  daysWorked: number;
  plCarry: number;
  plLapse: number;
  plCredit: number;
  plOpening: number;
}

export interface YearEndPreview {
  year: number;
  alreadyRun: { ranAt: string; ranByName: string | null } | null;
  /** Requests in the year still awaiting approval: must be decided first. */
  pendingRequests: number;
  lines: YearEndLine[];
}
