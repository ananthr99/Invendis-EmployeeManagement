import { useCallback, useState } from 'react';
import { can, type EmployeeListItem } from '@portal/shared';
import { exportEmployees, useEmployee, useEmployees, useMe } from '../../api/hooks';
import { ImportDrawer } from '../../components/ImportDrawer';
import { downloadSheet } from '../../lib/excel';
import {
  Button,
  Card,
  cx,
  ErrorText,
  fieldClass,
  Loading,
  PageHeader,
  SuccessText,
  today,
} from '../../components/ui';
import { EmployeeDrawer } from './EmployeeDrawer';

const STATUS_STYLE: Record<EmployeeListItem['employmentStatus'], string> = {
  probation: 'bg-amber-50 text-amber-800',
  permanent: 'bg-emerald-50 text-emerald-800',
  exited: 'bg-slate-100 text-slate-600',
};

/** Loads the full record before opening the drawer, so the form starts with real values. */
function EditDrawer({
  id,
  onClose,
  onSaved,
}: {
  id: number;
  onClose: () => void;
  onSaved: (m: string) => void;
}) {
  const { data, error } = useEmployee(id);
  if (error)
    return (
      <div className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit">
        <ErrorText error={error} />
      </div>
    );
  return data ? <EmployeeDrawer employee={data} onClose={onClose} onSaved={onSaved} /> : null;
}

export default function Employees() {
  const me = useMe().data!;
  const canWrite = can(me.roles, 'employees:write');
  const [search, setSearch] = useState('');
  const [includeExited, setIncludeExited] = useState(false);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const { data, isLoading, error } = useEmployees(search.trim(), includeExited);

  const close = useCallback(() => setEditing(null), []);
  const saved = useCallback((m: string) => {
    setEditing(null);
    setFlash(m);
  }, []);

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle="Reporting lines, roles and leave eligibility"
        actions={
          <>
            <Button
              variant="secondary"
              disabled={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  const rows = await exportEmployees(includeExited);
                  await downloadSheet(`employees-${today()}.xlsx`, [{ name: 'Employees', rows }]);
                } finally {
                  setExporting(false);
                }
              }}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
            {canWrite && (
              <>
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  Import
                </Button>
                <Button
                  onClick={() => {
                    setFlash(null);
                    setEditing('new');
                  }}
                >
                  + Add employee
                </Button>
              </>
            )}
          </>
        }
      />
      {flash && <SuccessText>{flash}</SuccessText>}
      <div className="flex flex-wrap items-center gap-4">
        <input
          type="search"
          aria-label="Search employees"
          placeholder="Search name, code or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={cx(fieldClass, 'max-w-md')}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand"
            checked={includeExited}
            onChange={(e) => setIncludeExited(e.target.checked)}
          />
          Show exited employees
        </label>
        {data && <span className="text-sm text-muted">{data.length} shown</span>}
      </div>
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        {data?.length === 0 && <p className="text-sm text-muted">No employees match “{search}”.</p>}
        {!!data?.length && (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs text-muted uppercase">
                <tr>
                  {[
                    'Code',
                    'Name',
                    'Designation',
                    'Department',
                    'Location',
                    'Status',
                    'Reports to',
                    'Roles',
                    '',
                  ].map((h) => (
                    <th key={h} className="px-5 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-muted">{e.id}</td>
                    <td className="px-5 py-3">
                      <div className="font-semibold">{e.fullName}</div>
                      <div className="text-xs text-muted">{e.email}</div>
                    </td>
                    <td className="px-5 py-3">{e.designation ?? '—'}</td>
                    <td className="px-5 py-3">{e.department ?? '—'}</td>
                    <td className="px-5 py-3">{e.location ?? '—'}</td>
                    <td className="px-5 py-3">
                      <span
                        className={cx(
                          'rounded-full px-2.5 py-1 text-xs font-semibold capitalize',
                          STATUS_STYLE[e.employmentStatus],
                        )}
                      >
                        {e.employmentStatus}
                      </span>
                    </td>
                    <td className="px-5 py-3">{e.managerName ?? '—'}</td>
                    <td className="px-5 py-3 capitalize">{e.roles?.split(',').join(', ') || '—'}</td>
                    <td className="px-5 py-3 text-right">
                      {canWrite && (
                        <Button
                          variant="ghost"
                          className="h-9"
                          aria-label={`Edit ${e.fullName}`}
                          onClick={() => {
                            setFlash(null);
                            setEditing(e.id);
                          }}
                        >
                          Edit
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {importing && (
        <ImportDrawer
          kind="employees"
          title="Import employees"
          intro="Add new employees and update existing ones (matched by employee code). Roles are not changed by imports. Tip: Export first to get everyone in the same format."
          onClose={() => setImporting(false)}
          onDone={(m) => {
            setImporting(false);
            setFlash(m);
          }}
        />
      )}
      {editing === 'new' && <EmployeeDrawer employee={null} onClose={close} onSaved={saved} />}
      {typeof editing === 'number' && <EditDrawer id={editing} onClose={close} onSaved={saved} />}
    </>
  );
}
