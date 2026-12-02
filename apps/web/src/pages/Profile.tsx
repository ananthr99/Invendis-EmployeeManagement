import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { profileUpdateSchema, type ProfileUpdate, type ProfileUpdateInput } from '@portal/shared';
import { useMe, useUpdateProfile } from '../api/hooks';
import { Button, Card, ErrorText, Field, fieldClass, fmtDate, PageHeader } from '../components/ui';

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
  const onSubmit = handleSubmit((v) => update.mutateAsync(v));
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
    </>
  );
}
