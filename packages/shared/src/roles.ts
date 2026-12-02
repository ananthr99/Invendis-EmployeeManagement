export const ROLES = ['employee', 'manager', 'management', 'hr', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  'self:read': ['employee'],
  'self:edit': ['employee'],
  'leave:apply': ['employee'],
  'approvals:act': ['manager', 'management', 'hr'],
  'approvals:override': ['hr'],
  'calendar:team': ['manager', 'hr', 'admin'],
  'calendar:all': ['hr', 'admin'],
  'employees:read': ['hr', 'admin'],
  'employees:write': ['hr', 'admin'],
  'policy:write': ['hr', 'admin'],
  'holidays:write': ['hr', 'admin'],
  'ledger:adjust': ['hr', 'admin'],
  'leave:on-behalf': ['hr'],
  'reports:read': ['hr', 'admin'],
  'year-end:run': ['admin'],
  'roles:assign': ['admin'],
  'settings:write': ['admin'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(roles: readonly Role[], permission: Permission): boolean {
  const allowed: readonly Role[] = PERMISSIONS[permission];
  return roles.some((r) => allowed.includes(r));
}

export interface NavItem {
  path: string;
  label: string;
  section: 'Me' | 'My team' | 'HR' | 'Admin';
  permission: Permission;
}

export const NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', section: 'Me', permission: 'self:read' },
  { path: '/apply', label: 'Apply leave', section: 'Me', permission: 'leave:apply' },
  { path: '/leaves', label: 'My leaves', section: 'Me', permission: 'self:read' },
  { path: '/profile', label: 'My profile', section: 'Me', permission: 'self:read' },
  { path: '/holidays', label: 'Holidays', section: 'Me', permission: 'self:read' },
  { path: '/approvals', label: 'Approvals', section: 'My team', permission: 'approvals:act' },
  { path: '/calendar', label: 'Team calendar', section: 'My team', permission: 'calendar:team' },
  { path: '/hr/employees', label: 'Employees', section: 'HR', permission: 'employees:read' },
  { path: '/hr/holidays', label: 'Holiday calendar', section: 'HR', permission: 'holidays:write' },
  { path: '/hr/balances', label: 'Leave balances', section: 'HR', permission: 'ledger:adjust' },
  { path: '/hr/reports', label: 'Reports', section: 'HR', permission: 'reports:read' },
  { path: '/admin/year-end', label: 'Year-end', section: 'Admin', permission: 'year-end:run' },
  { path: '/admin/settings', label: 'Settings', section: 'Admin', permission: 'settings:write' },
];

export const navFor = (roles: readonly Role[]) => NAV.filter((n) => can(roles, n.permission));
