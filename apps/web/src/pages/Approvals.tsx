import { useState } from 'react';
import { can, type QueueItem } from '@portal/shared';
import { useAct, useApprovals, useMe } from '../api/hooks';
import {
  Button,
  Card,
  ErrorText,
  fieldClass,
  fmtRange,
  Loading,
  PageHeader,
  ROLE_LABEL,
  TypeBadge,
} from '../components/ui';

function Row({ item, isHr, onDone }: { item: QueueItem; isHr: boolean; onDone: (msg: string) => void }) {
  const act = useAct();
  const [comment, setComment] = useState('');
  const [override, setOverride] = useState('');
  const needsOverride = !item.isMine;

  const submit = (action: 'approve' | 'reject') =>
    act.mutate(
      {
        stepId: item.stepId,
        action,
        comment: comment.trim() || undefined,
        overrideReason: needsOverride ? override.trim() : undefined,
      },
      {
        onSuccess: (r) =>
          onDone(
            action === 'reject'
              ? `Rejected ${item.employeeName}'s request. They have been notified by email.`
              : r.status === 'approved'
                ? `Approved ${item.employeeName}'s leave. It's now final.`
                : `Approved ${item.employeeName}'s leave. It has moved to the next approver.`,
          ),
      },
    );

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-semibold">{item.employeeName}</span>
        <span className="text-muted">{item.designation}</span>
        <TypeBadge code={item.leaveType} />
        <span>{fmtRange(item.from, item.to)}</span>
        <span className="text-muted">{item.days} day(s)</span>
        <span className="ml-auto rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
          Waiting: {ROLE_LABEL[item.stepRole] ?? item.stepRole}
        </span>
      </div>
      <p className="line-clamp-2 text-sm text-slate-700">{item.reason}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Comment"
          placeholder="Comment (required to reject)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className={`${fieldClass} max-w-xs`}
        />
        {needsOverride && isHr && (
          <input
            aria-label="Override reason"
            placeholder="Override reason (required)"
            value={override}
            onChange={(e) => setOverride(e.target.value)}
            className={`${fieldClass} max-w-xs`}
          />
        )}
        <Button
          onClick={() => submit('approve')}
          disabled={act.isPending || (needsOverride && override.trim().length < 5)}
        >
          {needsOverride ? 'Approve as HR' : 'Approve'}
        </Button>
        <Button
          variant="danger"
          onClick={() => submit('reject')}
          disabled={act.isPending || !comment.trim() || (needsOverride && override.trim().length < 5)}
        >
          Reject
        </Button>
      </div>
      {act.error && <ErrorText error={act.error} />}
    </li>
  );
}

export default function Approvals() {
  const me = useMe().data!;
  const isHr = can(me.roles, 'approvals:override');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const { data, isLoading, error } = useApprovals(scope);
  const [done, setDone] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Approvals"
        subtitle={
          isHr
            ? 'HR can act at any step. Overrides need a reason and are logged.'
            : 'Requests waiting at your step.'
        }
        actions={
          isHr && (
            <div role="tablist" className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
              {(['mine', 'all'] as const).map((s) => (
                <button
                  key={s}
                  role="tab"
                  aria-selected={scope === s}
                  onClick={() => setScope(s)}
                  className={`rounded-md px-3 py-2 ${scope === s ? 'bg-white font-semibold shadow-sm' : 'text-slate-600'}`}
                >
                  {s === 'mine' ? 'Awaiting me' : 'All pending'}
                </button>
              ))}
            </div>
          )
        }
      />
      {done && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {done}
        </p>
      )}
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data?.length === 0 && (
          <p className="text-sm text-muted">You're all caught up. Nothing is waiting for you.</p>
        )}
        <ul className="divide-y divide-line">
          {data?.map((i) => (
            <Row key={i.stepId} item={i} isHr={isHr} onDone={setDone} />
          ))}
        </ul>
      </Card>
    </>
  );
}
