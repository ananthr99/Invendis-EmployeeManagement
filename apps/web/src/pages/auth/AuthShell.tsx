import type { ReactNode } from 'react';

/** Two-panel layout for signed-out pages: brand on the left, the form on the right. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white md:flex-row">
      <section className="flex flex-col justify-between gap-8 bg-sidebar p-6 text-slate-300 md:flex-1 md:gap-10 md:p-14">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand font-bold text-white">
            i<span className="text-accent">.</span>
          </div>
          <div>
            <div className="font-bold text-white">Invendis</div>
            <div className="text-xs text-slate-400">Employee Portal</div>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <h1 className="max-w-md text-3xl leading-tight font-bold text-white md:text-4xl">
            Your leave, profile and holidays in one place.
          </h1>
          <ul className="flex flex-col gap-2 text-sm">
            <li>✓ Apply for leave and track every approval step</li>
            <li>✓ See your balances and the holiday calendar</li>
            <li>✓ Managers approve requests in one click</li>
          </ul>
        </div>
        <p className="text-xs text-slate-500">© Invendis Technologies</p>
      </section>
      <section className="flex min-w-0 grow items-center justify-center p-6 md:flex-1 md:p-14">
        <div className="flex w-full max-w-sm flex-col gap-5">
          <div>
            <h2 className="text-2xl font-bold">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
