import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import type { NavItem } from '@portal/shared';
import { useApprovals, useMe } from '../api/hooks';
import { signOut } from '../auth/session';
import { Button, cx, ErrorText, Loading } from './ui';

function ApprovalCount() {
  const { data } = useApprovals('mine');
  if (!data?.length) return null;
  return (
    <span className="ml-auto rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-900">
      {data.length}
    </span>
  );
}

export function Layout() {
  const { data: me, error, isLoading, refetch, isFetching } = useMe();
  if (isLoading)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading />
      </div>
    );
  if (error || !me)
    // e.g. no employee record for this Microsoft account: let them retry or switch account.
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-line bg-white p-6">
          <h1 className="text-lg font-bold">We couldn't load the portal</h1>
          <ErrorText error={error} />
          <div className="flex gap-3">
            <Button onClick={() => void refetch()} disabled={isFetching}>
              Try again
            </Button>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );

  const sections = me.nav.reduce<Record<string, NavItem[]>>(
    (acc, n) => ((acc[n.section] ??= []).push(n), acc),
    {},
  );

  return (
    <div className="flex min-h-screen flex-wrap">
      <aside className="flex flex-[1_1_232px] flex-col gap-7 bg-sidebar px-3.5 py-6 text-slate-300 md:max-w-64">
        <div className="flex items-center gap-2.5 px-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand font-bold text-white">
            i<span className="text-accent">.</span>
          </div>
          <div>
            <div className="font-bold text-white">Invendis</div>
            <div className="text-xs text-slate-400">Employee Portal</div>
          </div>
        </div>
        <nav aria-label="Main" className="flex grow flex-col gap-5">
          {Object.entries(sections).map(([section, items]) => (
            <div key={section} className="flex flex-col gap-0.5">
              <div className="px-3 pb-1.5 text-[11px] uppercase tracking-wider text-slate-400">{section}</div>
              {items.map((n) => (
                <NavLink
                  key={n.path}
                  to={n.path}
                  end={n.path === '/'}
                  className={({ isActive }) =>
                    cx(
                      'flex min-h-10 items-center rounded-lg px-3 text-sm',
                      isActive ? 'bg-white/10 font-semibold text-white' : 'hover:bg-white/5',
                    )
                  }
                >
                  {n.label}
                  {n.path === '/approvals' && <ApprovalCount />}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-2.5 border-t border-white/10 px-2.5 pt-3">
          <div className="min-w-0 grow">
            <div className="truncate text-sm font-semibold text-white">{me.employee.fullName}</div>
            <div className="truncate text-xs text-slate-400">
              {me.employee.designation} · {me.employee.id}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="shrink-0 rounded-md px-2 py-1 text-xs whitespace-nowrap text-slate-300 hover:bg-white/10"
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 px-6 py-7 md:px-9">
        {/* Pages are code-split: keep the sidebar while one loads. */}
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
