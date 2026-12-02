import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { profileUpdateSchema, type ProfileUpdate, type ProfileUpdateInput } from '@portal/shared';
import { z } from 'zod';
import { passwordSchema } from '@portal/shared';
import { ok } from '../api/client';
import { useChangePassword, useMe, useUpdateProfile } from '../api/hooks';
import {
  Button,
  Card,
  ErrorText,
  Field,
  fieldClass,
  fmtDate,
  PageHeader,
  PasswordInput,
  SuccessText,
} from '../components/ui';

const METHOD_LABEL = { microsoft: 'Microsoft 365', password: 'Email and password', dev: 'Local dev user' };

function SecurityCard() {
  const me = useMe().data!;
  const change = useChangePassword();
  const needsCurrent = me.hasPassword && me.authMethod === 'password';
  const schema = z
    .object({
      currentPassword: needsCurrent ? z.string().min(1, 'Enter your current password') : z.string(),
      newPassword: passwordSchema,
      confirm: z.string(),
    })
    .refine((v) => v.newPassword === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });
  const { register, handleSubmit, formState, reset } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const onSubmit = handleSubmit(async (v) => {
    const done = await ok(
      change.mutateAsync({ currentPassword: v.currentPassword || undefined, newPassword: v.newPassword }),
    );
    if (done) reset();
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-6"
    >
      <div>
        <h2 className="font-semibold">Sign-in &amp; security</h2>
        <p className="mt-1 text-sm text-muted">
          Signed in with <b>{METHOD_LABEL[me.authMethod]}</b>.{' '}
          {me.authMethod === 'password'
            ? 'Changing your password signs out your other devices.'
            : me.hasPassword
              ? 'You can also sign in with your work email and portal password.'
              : 'Set a portal password to also sign in with your work email.'}
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        {needsCurrent && (
          <Field label="Current password" error={formState.errors.currentPassword?.message}>
            <PasswordInput {...register('currentPassword')} autoComplete="current-password" />
          </Field>
        )}
        <Field
          label="New password"
          hint="8+ characters with a letter and a number"
          error={formState.errors.newPassword?.message}
        >
          <PasswordInput {...register('newPassword')} autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password" error={formState.errors.confirm?.message}>
          <PasswordInput {...register('confirm')} autoComplete="new-password" />
        </Field>
      </div>
      {change.error && <ErrorText error={change.error} />}
      {change.isSuccess && <SuccessText>Password saved. Other devices have been signed out.</SuccessText>}
      <div>
        <Button type="submit" disabled={formState.isSubmitting}>
          {me.hasPassword ? 'Change password' : 'Set password'}
        </Button>
      </div>
    </form>
  );
}

export default function Profile() {
  const e = useMe().data!.employee;
  const update = useUpdateProfile();
  // Inputs hold strings; the schema turns blanks into null ("clear this field").
  const { register, handleSubmit, formState } = useForm<ProfileUpdateInput, unknown, ProfileUpdate>({
    resolver: zodResolver(profileUpdateSchema),
    values: {
      mobile: e.mobile ?? '',
      personalEmail: e.personalEmail ?? '',
      emergencyName: e.emergencyName ?? '',
      emergencyPhone: e.emergencyPhone ?? '',
      address: e.address ?? '',
      bloodGroup: e.bloodGroup ?? '',
    },
  });
  const onSubmit = handleSubmit((v) => ok(update.mutateAsync(v)));
  const err = (k: keyof ProfileUpdate) => formState.errors[k]?.message;

  return (
    <>
      <PageHeader
        title="My profile"
        subtitle="Keep your contact details current. Job details are maintained by HR."
      />
      <div className="flex flex-wrap items-start gap-5">
        <form
          onSubmit={onSubmit}
          className="flex min-w-0 flex-[3_1_520px] flex-col gap-4 rounded-2xl border border-line bg-white p-6"
        >
          <h2 className="font-semibold">Contact &amp; personal</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Mobile" error={err('mobile')}>
              <input {...register('mobile')} className={fieldClass} />
            </Field>
            <Field label="Personal email" error={err('personalEmail')}>
              <input {...register('personalEmail')} className={fieldClass} />
            </Field>
            <Field label="Emergency contact name" error={err('emergencyName')}>
              <input {...register('emergencyName')} className={fieldClass} />
            </Field>
            <Field label="Emergency contact number" error={err('emergencyPhone')}>
              <input {...register('emergencyPhone')} className={fieldClass} />
            </Field>
            <Field label="Blood group" error={err('bloodGroup')}>
              <select {...register('bloodGroup')} className={fieldClass}>
                <option value="">Select</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Current address" error={err('address')}>
            <textarea rows={2} {...register('address')} className={`${fieldClass} h-auto py-2`} />
          </Field>
          {update.error && <ErrorText error={update.error} />}
          {update.isSuccess && <p className="text-sm text-emerald-700">Saved.</p>}
          <div>
            <Button type="submit" disabled={formState.isSubmitting}>
              Save changes
            </Button>
          </div>
        </form>
        <Card title="Job details (managed by HR)" className="flex-[2_1_340px]">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ['Employee ID', e.id],
              ['Joined', fmtDate(e.joinedOn)],
              ['Designation', e.designation],
              ['Department', e.department],
              ['Reporting manager', e.managerName],
              ['Head of department', e.hodName],
              ['Location', e.location],
              ['Status', e.employmentStatus],
            ].map(([k, v]) => (
              <div key={String(k)}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-semibold capitalize">{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
      <SecurityCard />
    </>
  );
}
