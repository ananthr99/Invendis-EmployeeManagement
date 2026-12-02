import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApprovalAction,
  ChangePasswordInput,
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
export const useEmployees = (search: string) =>
  useQuery({
    queryKey: ['employees', search],
    queryFn: () => api<Record<string, unknown>[]>(`/hr/employees?search=${encodeURIComponent(search)}`),
  });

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
