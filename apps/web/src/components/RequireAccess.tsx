import type { ReactNode } from 'react';
import { can, type Permission } from '@portal/shared';
import { useMe } from '../api/hooks';

/** Hides pages the user's roles don't allow. The API checks the same permission again. */
export function RequireAccess({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { data: me } = useMe();
  if (!me) return null;
  if (!can(me.roles, permission))
    return (
      <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
        You don't have access to this page.
      </p>
    );
  return children;
}
