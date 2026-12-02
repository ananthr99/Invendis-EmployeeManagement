import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@portal/shared';
import { ok } from '../../api/client';
import { useForgotPassword } from '../../api/hooks';
import { Button, ErrorText, Field, fieldClass, SuccessText } from '../../components/ui';
import { AuthShell } from './AuthShell';

export default function ForgotPassword() {
  const forgot = useForgotPassword();
  const { register, handleSubmit, formState } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const onSubmit = handleSubmit((v) => ok(forgot.mutateAsync(v)));

  return (
    <AuthShell
      title="Set or reset your password"
      subtitle="Enter your work email. We'll send you a link to choose a new password."
    >
      {forgot.data ? (
        <>
          <SuccessText>{forgot.data.message}</SuccessText>
          {forgot.data.devLink && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-xs text-amber-900">
              Local development: emails aren't sent.{' '}
              <a href={forgot.data.devLink} className="font-semibold underline">
                Open the link
              </a>
              .
            </p>
          )}
        </>
      ) : (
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
          {forgot.error && <ErrorText error={forgot.error} />}
          <Button type="submit" disabled={formState.isSubmitting} className="w-full">
            {formState.isSubmitting ? 'Sending…' : 'Send link'}
          </Button>
        </form>
      )}
      <Link to="/" className="text-sm font-semibold text-brand hover:underline">
        ← Back to sign in
      </Link>
    </AuthShell>
  );
}
