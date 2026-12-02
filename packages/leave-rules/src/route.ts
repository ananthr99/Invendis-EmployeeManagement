export type StepRole = 'RM' | 'HOD' | 'HR' | 'MGMT';

export interface RouteStep {
  seq: number;
  role: StepRole;
  approverId: number | null; // null for HR: any user with the HR role
  status: 'pending' | 'waiting';
}

/**
 * Builds the approval steps for a request from the leave type's route (e.g. 'RM,HOD,HR').
 * A step is dropped when nobody fills it, or when the same person already approves an earlier step.
 * If nothing is left, HR approves.
 */
export function buildRoute(
  route: string,
  emp: { managerId: number | null; hodId: number | null },
): RouteStep[] {
  const roles = route
    .split(',')
    .map((r) => r.trim().toUpperCase())
    .filter((r): r is StepRole => r === 'RM' || r === 'HOD' || r === 'HR' || r === 'MGMT');

  const steps: Omit<RouteStep, 'seq' | 'status'>[] = [];
  const seen = new Set<number>();
  for (const role of roles) {
    if (role === 'HR' || role === 'MGMT') {
      if (!steps.some((s) => s.role === role)) steps.push({ role, approverId: null });
      continue;
    }
    const id = role === 'RM' ? emp.managerId : emp.hodId;
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    steps.push({ role, approverId: id });
  }
  if (steps.length === 0) steps.push({ role: 'HR', approverId: null });
  return steps.map((s, i) => ({ ...s, seq: i + 1, status: i === 0 ? 'pending' : 'waiting' }));
}
