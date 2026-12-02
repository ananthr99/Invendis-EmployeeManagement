import { Controller, useForm, useWatch, type Path } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { can, employeeUpsertSchema, type EmployeeDetail, type EmployeeUpsert } from '@portal/shared';
import { ApiError } from '../../api/client';
import { useEmployees, useLookups, useMe, useSaveEmployee, useSendPasswordLink } from '../../api/hooks';
import { Button, cx, Drawer, ErrorText, Field, fieldClass, SuccessText, today } from '../../components/ui';

type FormInput = z.input<typeof employeeUpsertSchema>;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ROLE_OPTIONS = [
  { value: 'hr', label: 'HR', help: 'Approves at HR steps, manages employees, holidays and balances' },
  { value: 'admin', label: 'Admin', help: 'Everything HR can do, plus roles, settings and year-end' },
  { value: 'management', label: 'Management', help: 'Approves at Management steps' },
] as const;

const toNumberOrNull = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));
const toTextOrNull = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const blank = (): FormInput => ({
  id: undefined as unknown as number,
  email: '',
  fullName: '',
  designation: null,
  departmentId: null,
  locationId: null,
  gender: null,
  employmentStatus: 'probation',
  joinedOn: today(),
  confirmedOn: null,
  exitedOn: null,
  managerId: null,
  hodId: null,
  weeklyOff: '0,6',
  roles: [],
});

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-3 text-xs font-bold tracking-wider text-muted uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

const grid = 'grid grid-cols-1 gap-4 sm:grid-cols-2';

function PasswordAccess({ employee }: { employee: EmployeeDetail }) {
  const send = useSendPasswordLink();
  return (
    <Section title="Email + password sign-in">
      <p className="text-sm text-slate-700">
        {employee.hasPassword
          ? 'This employee has set a portal password.'
          : 'No portal password yet. They can still sign in with Microsoft.'}
      </p>
      <div>
        <Button
          variant="secondary"
          disabled={send.isPending || employee.employmentStatus === 'exited'}
          onClick={() => send.mutate(employee.id)}
        >
          {employee.hasPassword ? 'Send password reset link' : 'Send password setup link'}
        </Button>
      </div>
      {send.data && (
        <SuccessText>
          {send.data.message}{' '}
          {send.data.devLink && (
            <a className="font-semibold underline" href={send.data.devLink}>
              (local: open link)
            </a>
          )}
        </SuccessText>
      )}
      {send.error && <ErrorText error={send.error} />}
    </Section>
  );
}

export function EmployeeDrawer({
  employee,
  onClose,
  onSaved,
}: {
  /** null = add a new employee */
  employee: EmployeeDetail | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const me = useMe().data!;
  const isAdmin = can(me.roles, 'roles:assign');
  const lookups = useLookups();
  const people = useEmployees().data ?? [];
  const save = useSaveEmployee();
  const mode = employee ? 'update' : 'create';

  const { register, handleSubmit, control, formState, setError } = useForm<
    FormInput,
    unknown,
    EmployeeUpsert
  >({
    resolver: zodResolver(employeeUpsertSchema),
    defaultValues: employee ?? blank(),
  });
  const status = useWatch({ control, name: 'employmentStatus' });
  const err = (k: Path<FormInput>) => formState.errors[k as keyof FormInput]?.message as string | undefined;
  const others = people.filter((p) => p.id !== employee?.id);

  const onSubmit = handleSubmit(async (data) => {
    try {
      const r = await save.mutateAsync({ mode, data });
      const credit = r.clCredited
        ? ` ${r.clCredited} day${r.clCredited === 1 ? '' : 's'} of CL credited (pro-rata for the rest of the year).`
        : '';
      onSaved(`${data.fullName} ${mode === 'create' ? 'added' : 'saved'}.${credit}`);
    } catch (e) {
      // The banner shows save.error; also put field-level messages (e.g. "Already in use") on the field.
      if (e instanceof ApiError && Array.isArray(e.details))
        for (const d of e.details as { path?: string; message: string }[])
          if (d.path) setError(d.path as Path<FormInput>, { message: d.message });
    }
  });

  return (
    <Drawer
      title={employee ? `Edit ${employee.fullName}` : 'Add employee'}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form="employee-form" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? 'Saving…' : mode === 'create' ? 'Add employee' : 'Save changes'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form id="employee-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-7">
        <Section title="Identity">
          <div className={grid}>
            <Field label="Employee code" error={err('id')} hint={employee ? 'Cannot be changed' : undefined}>
              <input
                {...register('id', { setValueAs: (v) => (v === '' ? NaN : Number(v)) })}
                inputMode="numeric"
                readOnly={!!employee}
                className={cx(fieldClass, employee && 'bg-slate-50 text-muted')}
              />
            </Field>
            <Field label="Full name" error={err('fullName')}>
              <input {...register('fullName')} className={fieldClass} />
            </Field>
            <Field label="Work email" error={err('email')}>
              <input {...register('email')} type="email" className={fieldClass} />
            </Field>
            <Field label="Designation" error={err('designation')}>
              <input {...register('designation', { setValueAs: toTextOrNull })} className={fieldClass} />
            </Field>
            <Field label="Gender" error={err('gender')} hint="Decides eligibility for ML and maternity leave">
              <select {...register('gender', { setValueAs: toTextOrNull })} className={fieldClass}>
                <option value="">Not specified</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Organisation">
          <div className={grid}>
            <Field label="Department" error={err('departmentId')}>
              <select {...register('departmentId', { setValueAs: toNumberOrNull })} className={fieldClass}>
                <option value="">—</option>
                {lookups.data?.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Location" error={err('locationId')} hint="Decides which regional holidays apply">
              <select {...register('locationId', { setValueAs: toNumberOrNull })} className={fieldClass}>
                <option value="">—</option>
                {lookups.data?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Reporting manager" error={err('managerId')} hint="First approver for leave">
              <select {...register('managerId', { setValueAs: toNumberOrNull })} className={fieldClass}>
                <option value="">None</option>
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.id})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Head of department" error={err('hodId')}>
              <select {...register('hodId', { setValueAs: toNumberOrNull })} className={fieldClass}>
                <option value="">None</option>
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.id})
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Employment">
          <div className={grid}>
            <Field label="Status" error={err('employmentStatus')}>
              <select {...register('employmentStatus')} className={fieldClass}>
                <option value="probation">Probation</option>
                <option value="permanent">Permanent</option>
                <option value="exited">Exited</option>
              </select>
            </Field>
            <Field label="Joined on" error={err('joinedOn')}>
              <input {...register('joinedOn')} type="date" className={fieldClass} />
            </Field>
            <Field label="Confirmed on" error={err('confirmedOn')} hint="End of probation">
              <input
                {...register('confirmedOn', { setValueAs: toTextOrNull })}
                type="date"
                className={fieldClass}
              />
            </Field>
            {(status === 'exited' || employee?.exitedOn) && (
              <Field
                label="Exited on"
                error={err('exitedOn')}
                hint="Exited employees can't sign in and are hidden from lists"
              >
                <input
                  {...register('exitedOn', { setValueAs: toTextOrNull })}
                  type="date"
                  className={fieldClass}
                />
              </Field>
            )}
          </div>
          <Controller
            control={control}
            name="weeklyOff"
            render={({ field, fieldState }) => {
              const set = new Set(field.value ? field.value.split(',') : []);
              const toggle = (d: string) => {
                if (set.has(d)) set.delete(d);
                else set.add(d);
                field.onChange([...set].sort().join(','));
              };
              return (
                <div className="flex flex-col gap-1.5 text-sm" role="group" aria-labelledby="weekly-off">
                  <span id="weekly-off" className="font-semibold text-slate-800">
                    Weekly off days
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((label, i) => (
                      <label
                        key={label}
                        className={cx(
                          'flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3',
                          set.has(String(i))
                            ? 'border-brand bg-brand-soft font-semibold text-brand'
                            : 'border-slate-300',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={set.has(String(i))}
                          onChange={() => toggle(String(i))}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  {fieldState.error && (
                    <span className="text-xs text-red-700">{fieldState.error.message}</span>
                  )}
                </div>
              );
            }}
          />
        </Section>

        <Section title="Portal roles">
          <p className="-mt-2 text-xs text-muted">
            Everyone is an Employee. Manager is automatic for anyone who has people reporting to them.
            {!isAdmin && ' Only admins can change these.'}
          </p>
          <Controller
            control={control}
            name="roles"
            render={({ field }) => (
              <div className="flex flex-col gap-2">
                {ROLE_OPTIONS.map((r) => {
                  const checked = (field.value ?? []).includes(r.value);
                  return (
                    <label
                      key={r.value}
                      className={cx(
                        'flex items-start gap-3 text-sm',
                        !isAdmin && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-brand"
                        disabled={!isAdmin}
                        checked={checked}
                        onChange={() =>
                          field.onChange(
                            checked
                              ? (field.value ?? []).filter((x) => x !== r.value)
                              : [...(field.value ?? []), r.value],
                          )
                        }
                      />
                      <span>
                        <b>{r.label}</b>
                        <span className="block text-xs text-muted">{r.help}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          />
        </Section>

        {save.error && <ErrorText error={save.error} />}
      </form>

      {employee && (
        <div className="mt-7 border-t border-line pt-6">
          <PasswordAccess employee={employee} />
        </div>
      )}
    </Drawer>
  );
}
