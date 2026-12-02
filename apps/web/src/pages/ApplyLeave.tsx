import { useEffect, useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router';
import { leaveApplySchema, leaveDraftSchema, type LeaveApply } from '@portal/shared';
import { ApiError, ok } from '../api/client';
import { useApply, useLeaveTypes, useMe, usePreview } from '../api/hooks';
import {
  Button,
  Card,
  ErrorText,
  Field,
  fieldClass,
  fmtDate,
  PageHeader,
  ROLE_LABEL,
} from '../components/ui';

export default function ApplyLeave() {
  const navigate = useNavigate();
  const me = useMe().data!;
  const types = useLeaveTypes();
  const preview = usePreview();
  const apply = useApply();

  const { register, handleSubmit, control, formState } = useForm<LeaveApply>({
    resolver: zodResolver(leaveApplySchema),
    defaultValues: {
      leaveType: 'CL',
      from: '',
      to: '',
      fromHalf: 'full',
      toHalf: 'full',
      reason: '',
      contactPhone: me.employee.mobile ?? '',
    },
  });
  const [leaveType, from, to, fromHalf, toHalf] = useWatch({
    control,
    name: ['leaveType', 'from', 'to', 'fromHalf', 'toHalf'],
  });
  const draft = useMemo(
    () => leaveDraftSchema.safeParse({ leaveType, from, to: to || from, fromHalf, toHalf }),
    [leaveType, from, to, fromHalf, toHalf],
  );
  const type = types.data?.find((t) => t.code === leaveType);

  const { mutate: runPreview } = preview;
  useEffect(() => {
    if (draft.success) runPreview(draft.data);
  }, [draft, runPreview]);

  const blocked = preview.data?.issues.some((i) => i.severity === 'block') ?? true;
  const onSubmit = handleSubmit(async (v) => {
    if (!(await ok(apply.mutateAsync({ ...v, to: v.to || v.from })))) return;
    const first = preview.data?.route[0];
    const who = first ? (first.approverName ?? ROLE_LABEL[first.role] ?? first.role) : 'your approver';
    navigate('/leaves', { state: { flash: `Leave request submitted. It's now waiting for ${who}.` } });
  });

  return (
    <>
      <PageHeader
        title="Apply leave"
        subtitle="Weekends and holidays between two leave days count as leave (sandwich rule)."
      />
      <div className="flex flex-wrap items-start gap-5">
        <form
          onSubmit={onSubmit}
          className="flex min-w-0 flex-[3_1_520px] flex-col gap-5 rounded-2xl border border-line bg-white p-6"
        >
          <Field label="Leave type" hint={type?.description ?? undefined}>
            <select {...register('leaveType')} className={fieldClass}>
              {types.data?.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="From" error={formState.errors.from?.message}>
              <input type="date" {...register('from')} className={fieldClass} />
            </Field>
            <Field label="To" error={formState.errors.to?.message}>
              <input type="date" {...register('to')} className={fieldClass} />
            </Field>
            {type?.halfDay && (
              <>
                <Field label="First day">
                  <select {...register('fromHalf')} className={fieldClass}>
                    <option value="full">Full day</option>
                    <option value="second">Second half only</option>
                  </select>
                </Field>
                <Field label="Last day">
                  <select {...register('toHalf')} className={fieldClass}>
                    <option value="full">Full day</option>
                    <option value="first">First half only</option>
                  </select>
                </Field>
              </>
            )}
          </div>
          <Field label="Reason" error={formState.errors.reason?.message}>
            <textarea rows={3} {...register('reason')} className={`${fieldClass} h-auto py-2`} />
          </Field>
          <Field label="Contact number during leave" error={formState.errors.contactPhone?.message}>
            <input {...register('contactPhone')} className={fieldClass} />
          </Field>
          {apply.error && <ErrorText error={apply.error} />}
          <div>
            <Button type="submit" disabled={blocked || formState.isSubmitting}>
              Submit for approval
            </Button>
          </div>
        </form>

        <aside className="flex min-w-0 flex-[2_1_340px] flex-col gap-5">
          <Card title="Leave calculation">
            {!preview.data && !preview.error && (
              <p className="text-sm text-muted">Pick dates to see the day count and balance.</p>
            )}
            {preview.error && (
              <ErrorText
                error={preview.error instanceof ApiError ? preview.error : new Error('Could not calculate')}
              />
            )}
            {preview.data && (
              <div className="flex flex-col gap-3 text-sm">
                <ul className="flex flex-col gap-1">
                  {preview.data.breakdown.map((d) => (
                    <li key={d.date} className="flex justify-between">
                      <span>{fmtDate(d.date)}</span>
                      <span className={d.value ? 'font-semibold text-brand' : 'text-muted'}>
                        {d.kind === 'sandwiched'
                          ? 'sandwiched · 1'
                          : d.value
                            ? `${d.value} day`
                            : d.kind.replace('_', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-between border-t border-line pt-3 font-bold">
                  <span>Total</span>
                  <span>{preview.data.days} day(s)</span>
                </div>
                {preview.data.availableBefore !== null && (
                  <div className="flex justify-between text-slate-700">
                    <span>Balance after approval</span>
                    <span>
                      {preview.data.availableBefore} → <b>{preview.data.availableAfter}</b>
                    </span>
                  </div>
                )}
                {preview.data.issues.map((i) => (
                  <p
                    key={i.code}
                    className={
                      i.severity === 'block'
                        ? 'rounded-lg bg-red-50 px-3 py-2 text-red-800'
                        : 'rounded-lg bg-amber-50 px-3 py-2 text-amber-900'
                    }
                  >
                    {i.message}
                  </p>
                ))}
              </div>
            )}
          </Card>
          {preview.data && (
            <Card title="Approval route">
              <ol className="flex flex-col gap-3 text-sm">
                {preview.data.route.map((s, i) => (
                  <li key={s.role} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                      {i + 1}
                    </span>
                    <span>
                      <b>{s.approverName ?? ROLE_LABEL[s.role]}</b>
                      <span className="block text-muted">{ROLE_LABEL[s.role]}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
