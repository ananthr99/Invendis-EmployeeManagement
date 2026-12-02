import { can, type EmployeeUpsert } from '@portal/shared';
import type { CurrentUser, Env } from '../env';
import { fail } from '../lib/http';
import { deleteSessionsStmt } from '../repos/auth';
import * as employees from '../repos/employees';
import { auditStmt } from '../repos/outbox';

const sameRoles = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((r, i) => r === [...b].sort()[i]);

/** Creates or updates an employee after checks the schema can't do (they need the database). */
export async function save(env: Env, user: CurrentUser, e: EmployeeUpsert, mode: 'create' | 'update') {
  const db = env.DB;
  const found = await employees.exists(db, e.id);
  if (mode === 'create' && found)
    fail(409, `Employee code ${e.id} is already in use`, [{ path: 'id', message: 'Already in use' }]);
  if (mode === 'update' && !found) fail(404, 'Employee not found');

  const owner = await employees.emailOwner(db, e.email);
  if (owner !== null && owner !== e.id)
    fail(409, `${e.email} already belongs to employee ${owner}`, [
      { path: 'email', message: 'Already in use' },
    ]);

  const refs = [e.managerId, e.hodId].filter((x): x is number => x !== null);
  const active = await employees.activeIds(db, refs);
  if (e.managerId !== null && !active.has(e.managerId))
    fail(400, 'Reporting manager must be an active employee', [
      { path: 'managerId', message: 'Not an active employee' },
    ]);
  if (e.hodId !== null && !active.has(e.hodId))
    fail(400, 'HOD must be an active employee', [{ path: 'hodId', message: 'Not an active employee' }]);
  if (mode === 'update' && e.managerId !== null && (await employees.wouldLoop(db, e.id, e.managerId)))
    fail(400, 'That reporting manager reports (directly or indirectly) to this employee', [
      { path: 'managerId', message: 'Creates a reporting loop' },
    ]);

  // Only admins may change HR / Admin / Management roles; HR can still edit everything else.
  const current = mode === 'update' ? await employees.assignedRoles(db, e.id) : [];
  const rolesChanged = !sameRoles(current, e.roles);
  if (rolesChanged && !can(user.roles, 'roles:assign'))
    fail(403, 'Only admins can change HR, Admin or Management roles');
  if (rolesChanged && e.id === user.id && current.includes('admin') && !e.roles.includes('admin'))
    fail(400, 'You cannot remove your own Admin role');

  await db.batch([
    mode === 'create' ? employees.insertStmt(db, e) : employees.updateStmt(db, e),
    ...(rolesChanged ? employees.setRolesStmts(db, e.id, e.roles) : []),
    // Someone who has left must lose access immediately, not when their session expires.
    ...(e.employmentStatus === 'exited' ? [deleteSessionsStmt(db, e.id)] : []),
    auditStmt(db, user.id, mode === 'create' ? 'employee.created' : 'employee.updated', 'employee', e.id, e),
  ]);
}
