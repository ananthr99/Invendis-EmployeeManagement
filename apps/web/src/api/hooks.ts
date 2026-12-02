import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApprovalAction,
  ChangePasswordInput,
  EmployeeDetail,
  EmployeeListItem,
  EmployeeUpsert,
  BalanceRow,
  EmployeeLedger,
  HolidayAdminRow,
  ImportKind,
  ImportResult,
  LedgerEntryInput,
  HolidayInput,
  Lookups,
  ForgotPasswordInput,
  ForgotPasswordResult,
  LoginInput,
  ResetPasswordInput,
  Balance,
  Holiday,
  LeaveApply,
  LeaveDraft,
  LeaveRequest,
  LeaveTypeInfo,
  Me,
  PreviewResult,
  ProfileUpdate,
  QueueItem,
} from '@portal/shared';
import { api } from './client';

const year = () => new Date().getFullYear();

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), staleTime: 5 * 60_000 });
export const useLeaveTypes = () =>
  useQuery({ queryKey: ['types'], queryFn: () => api<LeaveTypeInfo[]>('/leave/types') });
export const useBalances = (y = year()) =>
  useQuery({ queryKey: ['balances', y], queryFn: () => api<Balance[]>(`/leave/balances?year=${y}`) });
export const useRequests = (y = year()) =>
  useQuery({ queryKey: ['requests', y], queryFn: () => api<LeaveRequest[]>(`/leave/requests?year=${y}`) });
export const useHolidays = (y = year()) =>
  useQuery({ queryKey: ['holidays', y], queryFn: () => api<Holiday[]>(`/holidays?year=${y}`) });
export const useApprovals = (scope: 'mine' | 'all') =>
  useQuery({ queryKey: ['approvals', scope], queryFn: () => api<QueueItem[]>(`/approvals?scope=${scope}`) });
export const useEmployees = (search = '', includeExited = false) =>
  useQuery({
    queryKey: ['employees', search, includeExited],
    queryFn: () =>
      api<EmployeeListItem[]>(
        `/hr/employees?search=${encodeURIComponent(search)}&includeExited=${includeExited}`,
      ),
    placeholderData: (prev) => prev, // keep the table while typing a search
  });
export const useEmployee = (id: number | null) =>
  useQuery({
    queryKey: ['employee', id],
    queryFn: () => api<EmployeeDetail>(`/hr/employees/${id}`),
    enabled: id !== null,
  });
export const useLookups = () =>
  useQuery({ queryKey: ['lookups'], queryFn: () => api<Lookups>('/hr/lookups'), staleTime: 10 * 60_000 });
export const useSaveEmployee = () =>
  useInvalidating(
    ({ mode, data }: { mode: 'create' | 'update'; data: EmployeeUpsert }) =>
      mode === 'create'
        ? api<{ clCredited: number }>('/hr/employees', { method: 'POST', json: data })
        : api<{ clCredited: number }>(`/hr/employees/${data.id}`, { method: 'PUT', json: data }),
    [['employees'], ['employee'], ['me']],
  );

export const usePreview = () =>
  useMutation({
    mutationFn: (d: LeaveDraft) => api<PreviewResult>('/leave/preview', { method: 'POST', json: d }),
  });

function useInvalidating<V, R>(fn: (v: V) => Promise<R>, keys: string[][]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k })),
  });
}

export const useApply = () =>
  useInvalidating(
    (d: LeaveApply) => api<{ id: number }>('/leave/requests', { method: 'POST', json: d }),
    [['requests'], ['balances']],
  );
export const useWithdraw = () =>
  useInvalidating(
    (id: number) => api(`/leave/requests/${id}/withdraw`, { method: 'POST' }),
    [['requests'], ['balances']],
  );
export const useAct = () =>
  useInvalidating(
    ({ stepId, ...a }: ApprovalAction & { stepId: number }) =>
      api<{ status: string }>(`/approvals/${stepId}`, { method: 'POST', json: a }),
    [['approvals']],
  );
export const useUpdateProfile = () =>
  useInvalidating((d: ProfileUpdate) => api('/me', { method: 'PATCH', json: d }), [['me']]);

// Sign-in (public endpoints)
export const useLogin = () =>
  useMutation({
    mutationFn: (d: LoginInput) => api<{ ok: true }>('/auth/login', { method: 'POST', json: d }),
  });
export const useForgotPassword = () =>
  useMutation({
    mutationFn: (d: ForgotPasswordInput) =>
      api<ForgotPasswordResult>('/auth/forgot-password', { method: 'POST', json: d }),
  });
export const useResetPassword = () =>
  useMutation({
    mutationFn: (d: ResetPasswordInput) =>
      api<{ ok: true }>('/auth/reset-password', { method: 'POST', json: d }),
  });
export const useChangePassword = () =>
  useInvalidating(
    (d: ChangePasswordInput) => api<{ ok: true }>('/me/password', { method: 'POST', json: d }),
    [['me']],
  );
export const useSendPasswordLink = () =>
  useMutation({
    mutationFn: (employeeId: number) =>
      api<ForgotPasswordResult>(`/hr/employees/${employeeId}/password-link`, { method: 'POST' }),
  });

// HR: holiday calendar
export const useHolidayAdmin = (y: number) =>
  useQuery({
    queryKey: ['holiday-admin', y],
    queryFn: () => api<HolidayAdminRow[]>(`/hr/holidays?year=${y}`),
  });
export const useSaveHoliday = () =>
  useInvalidating(
    ({ id, data }: { id: number | null; data: HolidayInput }) =>
      id === null
        ? api('/hr/holidays', { method: 'POST', json: data })
        : api(`/hr/holidays/${id}`, { method: 'PUT', json: data }),
    [['holiday-admin'], ['holidays']],
  );
export const useDeleteHoliday = () =>
  useInvalidating(
    (id: number) => api(`/hr/holidays/${id}`, { method: 'DELETE' }),
    [['holiday-admin'], ['holidays']],
  );

// HR: balances and ledger
export const useBalanceTable = (y: number, search: string) =>
  useQuery({
    queryKey: ['balance-table', y, search],
    queryFn: () => api<BalanceRow[]>(`/hr/balances?year=${y}&search=${encodeURIComponent(search)}`),
    placeholderData: (prev) => prev,
  });
export const useEmployeeLedger = (id: number | null, y: number) =>
  useQuery({
    queryKey: ['ledger', id, y],
    queryFn: () => api<EmployeeLedger>(`/hr/balances/${id}?year=${y}`),
    enabled: id !== null,
  });
export const useAddLedgerEntry = () =>
  useInvalidating(
    (d: LedgerEntryInput) => api('/hr/ledger', { method: 'POST', json: d }),
    [['balance-table'], ['ledger'], ['balances']],
  );

// HR: spreadsheet import / export
export const useImport = (kind: ImportKind) =>
  useInvalidating(
    (d: { rows: Record<string, string>[]; dryRun: boolean; year?: number }) =>
      api<ImportResult>(`/hr/import/${kind}`, { method: 'POST', json: d }),
    [
      ['employees'],
      ['employee'],
      ['holiday-admin'],
      ['holidays'],
      ['balance-table'],
      ['ledger'],
      ['balances'],
    ],
  );
export const exportEmployees = (includeExited: boolean) =>
  api<Record<string, unknown>[]>(`/hr/export/employees?includeExited=${includeExited}`);
