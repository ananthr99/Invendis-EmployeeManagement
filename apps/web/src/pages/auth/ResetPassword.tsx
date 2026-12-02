import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { passwordSchema } from '@portal/shared';
import { ok } from '../../api/client';
import { useResetPassword } from '../../api/hooks';
import { Button, ErrorText, Field, PasswordInput } from '../../components/ui';
import { AuthShell } from './AuthShell';

export const newPasswordForm = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });
type NewPassword = z.infer<typeof newPasswordForm>;

export default function ResetPassword() {
  const token = useSearchParams()[0].get('token') ?? '';
  const navigate = useNavigate();
  const reset = useResetPassword();
  const { register, handleSubmit, formState } = useForm<NewPassword>({
    resolver: zodResolver(newPasswordForm),
    defaultValues: { password: '', confirm: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    if (!(await ok(reset.mutateAsync({ token, password: v.password })))) return;
    navigate('/', {
      replace: true,
      state: { flash: 'Password saved. Sign in with your email and new password.' },
    });
  });

  if (!token)
    return (
      <AuthShell title="Link not valid" subtitle="This password link is incomplete.">
        <Link to="/forgot-password" className="text-sm font-semibold text-brand hover:underline">
          Request a new link
        </Link>
      </AuthShell>
    );

  return (
    <AuthShell title="Choose a new password" subtitle="At least 8 characters, with a letter and a number.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="New password" error={formState.errors.password?.message}>
          <PasswordInput {...register('password')} autoComplete="new-password" autoFocus />
        </Field>
        <Field label="Confirm new password" error={formState.errors.confirm?.message}>
          <PasswordInput {...register('confirm')} autoComplete="new-password" />
        </Field>
        {reset.error && <ErrorText error={reset.error} />}
        <Button type="submit" disabled={formState.isSubmitting} className="w-full">
          {formState.isSubmitting ? 'Saving…' : 'Save password'}
        </Button>
      </form>
      {reset.error && (
        <Link to="/forgot-password" className="text-sm font-semibold text-brand hover:underline">
          Request a new link
        </Link>
      )}
    </AuthShell>
  );
}
