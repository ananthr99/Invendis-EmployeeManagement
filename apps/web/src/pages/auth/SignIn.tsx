import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router';
import { loginSchema, type LoginInput } from '@portal/shared';
import { ok } from '../../api/client';
import { useLogin } from '../../api/hooks';
import { microsoftConfigured, microsoftSignIn } from '../../auth/msal';
import { devUserAvailable, markPasswordSignIn, continueAsDevUser } from '../../auth/session';
import { Button, ErrorText, Field, fieldClass, PasswordInput, SuccessText } from '../../components/ui';
import { AuthShell } from './AuthShell';

const MicrosoftLogo = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 21 21">
    <rect x="1" y="1" width="9" height="9" fill="#f25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
    <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
    <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
  </svg>
);

export default function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const flash = (useLocation().state as { flash?: string } | null)?.flash;
  const login = useLogin();
  const [msError, setMsError] = useState<unknown>(null);
  const { register, handleSubmit, formState } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    if (!(await ok(login.mutateAsync(v)))) return;
    markPasswordSignIn();
    onSignedIn();
  });

  const startMicrosoft = () => {
    setMsError(null);
    microsoftSignIn().catch(setMsError);
  };

  return (
    <AuthShell title="Sign in" subtitle="Welcome back. Choose how you want to sign in.">
      {flash && <SuccessText>{flash}</SuccessText>}

      <div className="flex flex-col gap-1.5">
        <Button
          variant="secondary"
          onClick={startMicrosoft}
          disabled={!microsoftConfigured}
          className="w-full"
        >
          <MicrosoftLogo />
          Sign in with Microsoft
        </Button>
        <p className="text-xs text-muted">
          {microsoftConfigured
            ? 'Use your Invendis Microsoft 365 account.'
            : 'Microsoft sign-in is not set up in this environment yet.'}
        </p>
        {msError ? <ErrorText error={msError} /> : null}
      </div>

      <div className="flex items-center gap-3 text-xs text-muted" role="separator">
        <span className="h-px grow bg-line" />
        or sign in with email
        <span className="h-px grow bg-line" />
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Work email" error={formState.errors.email?.message}>
          <input
            {...register('email')}
            type="email"
            autoComplete="username"
            placeholder="name@invendis.com"
            className={fieldClass}
            autoFocus
          />
        </Field>
        <div className="flex flex-col gap-1.5 text-sm">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="font-semibold text-slate-800">
              Password
            </label>
            <Link to="/forgot-password" className="text-xs font-semibold text-brand hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="password" {...register('password')} autoComplete="current-password" />
          {formState.errors.password && (
            <span className="text-xs text-red-700">{formState.errors.password.message}</span>
          )}
        </div>
        {login.error && <ErrorText error={login.error} />}
        <Button type="submit" disabled={formState.isSubmitting} className="w-full">
          {formState.isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      {devUserAvailable() && (
        <Button variant="ghost" onClick={continueAsDevUser} className="w-full">
          Local dev: continue as {devUserAvailable()}
        </Button>
      )}

      <p className="text-xs text-muted">
        First time? Use <b>Forgot password</b> to set one. We will email a link to your work address.
      </p>
    </AuthShell>
  );
}
