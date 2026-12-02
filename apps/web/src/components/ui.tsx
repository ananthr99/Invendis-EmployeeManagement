import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { ApiError } from '../api/client';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark disabled:bg-slate-300 disabled:text-slate-600',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
  danger: 'border border-slate-200 bg-white text-red-700 hover:bg-red-50',
  ghost: 'text-brand hover:bg-brand-soft',
};

export function Button({
  variant = 'primary',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
    />
  );
}

export function Card({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('rounded-2xl border border-line bg-white', className)}>
      {title && (
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </div>
      )}
      <div className="px-5 pb-5 pt-2">{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}

const typeColors: Record<string, string> = {
  CL: 'bg-blue-50 text-blue-800',
  PL: 'bg-emerald-50 text-emerald-800',
  ML: 'bg-pink-50 text-pink-800',
  MAT: 'bg-violet-50 text-violet-800',
};
export const TypeBadge = ({ code }: { code: string }) => (
  <span
    className={cx(
      'rounded-md px-2 py-0.5 text-xs font-bold',
      typeColors[code] ?? 'bg-slate-100 text-slate-700',
    )}
  >
    {code}
  </span>
);

const statusColors: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800',
  approved: 'bg-emerald-50 text-emerald-800',
  rejected: 'bg-red-50 text-red-800',
  withdrawn: 'bg-slate-100 text-slate-700',
  cancelled: 'bg-slate-100 text-slate-700',
};
export const StatusBadge = ({ status }: { status: string }) => (
  <span
    className={cx(
      'rounded-full px-2.5 py-1 text-xs font-semibold capitalize',
      statusColors[status] ?? 'bg-slate-100',
    )}
  >
    {status}
  </span>
);

export const fieldClass =
  'h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:outline-2 focus:outline-brand';

/**
 * Label + control + hint/error. The label is tied to the control by id (not by wrapping), so extra
 * buttons next to the input (e.g. Show password) don't leak into its accessible name.
 */
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}) {
  const auto = useId();
  const id = children.props.id ?? auto;
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-semibold text-slate-800">
        {label}
      </label>
      {cloneElement(children, {
        id,
        'aria-describedby': note ? noteId : undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {note && (
        <span id={noteId} className={cx('text-xs', error ? 'text-red-700' : 'text-muted')}>
          {note}
        </span>
      )}
    </div>
  );
}

export const Loading = () => (
  <p role="status" className="flex items-center gap-2 text-sm text-muted">
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand" />
    Loading…
  </p>
);

/**
 * Extra messages the API attached to an error, e.g. leave-policy issues. Details with a field `path`
 * are left out: forms show those next to the field.
 */
function detailMessages(error: unknown): string[] {
  const d = error instanceof ApiError ? error.details : undefined;
  if (!Array.isArray(d)) return [];
  return d
    .filter((x: unknown) => x && typeof x === 'object' && 'message' in x && !('path' in x && x.path))
    .map((x: { message: unknown }) => String(x.message));
}

export function ErrorText({ error }: { error: unknown }) {
  const message =
    error instanceof TypeError
      ? 'Could not reach the server. Check your connection and try again.'
      : error instanceof Error
        ? error.message
        : 'Something went wrong';
  const details = detailMessages(error).filter((m) => m !== message);
  return (
    <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
      <p>{message}</p>
      {details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {details.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Today's date (YYYY-MM-DD) in the user's own timezone, not UTC. */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export const fmtRange = (from: string, to: string) =>
  from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;

export { cx };

/** Approval step codes (request_steps.step_role) in plain words. */
export const ROLE_LABEL: Record<string, string> = {
  RM: 'Reporting manager',
  HOD: 'Head of department',
  HR: 'HR',
  MGMT: 'Management',
};

/** Password input with a Show/Hide toggle. Accepts react-hook-form's register() props (incl. ref). */
export function PasswordInput({
  className,
  ref,
  ...p
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        {...p}
        ref={ref}
        type={show ? 'text' : 'password'}
        className={cx(fieldClass, 'pr-16', className)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-1 my-1 rounded-md px-2.5 text-xs font-semibold text-brand hover:bg-brand-soft"
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export const SuccessText = ({ children }: { children: ReactNode }) => (
  <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
    {children}
  </p>
);

/** Side panel over the page (full screen on phones). Escape or the backdrop closes it. */
export function Drawer({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-2xl flex-col bg-white shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md px-2 py-1 text-xl leading-none text-muted hover:bg-slate-100"
          >
            ×
          </button>
        </div>
        <div className="grow overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap gap-3 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}
