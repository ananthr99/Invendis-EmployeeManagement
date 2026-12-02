import { devUser, getMicrosoftToken } from '../auth/msal';
import { authMode, SESSION_EXPIRED_EVENT } from '../auth/session';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/**
 * Calls the API. Auth depends on how the user signed in: dev header, Microsoft bearer token,
 * or (email + password) the session cookie, which the browser sends on its own.
 */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const mode = authMode();
  if (mode === 'dev' && devUser) headers.set('x-dev-user', devUser);
  else if (mode === 'microsoft') headers.set('authorization', `Bearer ${await getMicrosoftToken()}`);
  if (init.json !== undefined) headers.set('content-type', 'application/json');

  const res = await fetch(`/api${path}`, {
    ...init,
    headers,
    credentials: 'same-origin',
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401 && mode !== null && !path.startsWith('/auth/'))
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  if (!res.ok) throw new ApiError(res.status, body?.error ?? res.statusText, body?.details);
  return body as T;
}

/**
 * For form submits: resolves true/false instead of throwing. The mutation keeps the error for the UI,
 * and react-hook-form would otherwise rethrow it as an uncaught promise rejection.
 */
export const ok = (p: Promise<unknown>): Promise<boolean> =>
  p.then(
    () => true,
    () => false,
  );
