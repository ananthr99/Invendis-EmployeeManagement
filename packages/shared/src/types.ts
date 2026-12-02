import type { NavItem, Role } from './roles';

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
