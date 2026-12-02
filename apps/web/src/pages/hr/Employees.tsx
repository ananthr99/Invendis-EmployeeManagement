import { useState } from 'react';
import { useEmployees } from '../../api/hooks';
import { Card, ErrorText, fieldClass, Loading, PageHeader } from '../../components/ui';

// TODO: add/edit drawer (PUT /api/hr/employees/:id), Excel import/export with SheetJS.
export default function Employees() {
  const [search, setSearch] = useState('');
  const { data, isLoading, error } = useEmployees(search);
  return (
    <>
      <PageHeader title="Employees" subtitle="Reporting lines, roles and leave eligibility" />
      <input
        aria-label="Search"
        placeholder="Search name, code, email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className={`${fieldClass} max-w-md`}
      />
      <Card>
        {isLoading && <Loading />}
        {error && <ErrorText error={error} />}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted">
              <tr>
                {[
                  'Code',
                  'Name',
                  'Designation',
                  'Department',
                  'Location',
                  'Status',
                  'Reports to',
                  'HOD',
                  'Roles',
                ].map((h) => (
                  <th key={h} className="px-3 py-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data?.map((e) => (
                <tr key={String(e.id)}>
                  {[
                    'id',
                    'fullName',
                    'designation',
                    'department',
                    'location',
                    'employmentStatus',
                    'managerName',
                    'hodName',
                    'roles',
                  ].map((k) => (
                    <td key={k} className="px-3 py-3">
                      {String(e[k] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
