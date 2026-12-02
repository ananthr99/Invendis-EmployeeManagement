// Which sign-in method this tab is using, and the matching sign-in/out actions.
//   dev       : local only, VITE_DEV_USER sent as X-Dev-User
//   microsoft : MSAL access token sent as Authorization: Bearer
//   password  : HttpOnly session cookie set by POST /api/auth/login (sent automatically)
import type { AuthMethod } from '@portal/shared';
import { devUser, microsoftSignOut, startMicrosoft } from './msal';

let mode: AuthMethod | null = null;
export const authMode = () => mode;

/** Runs once on load. Returns true when someone is signed in by any method. */
export async function startAuth(): Promise<boolean> {
  if (devUser) return ((mode = 'dev'), true);
  try {
    if (await startMicrosoft()) return ((mode = 'microsoft'), true);
  } catch (e) {
    console.warn('Microsoft sign-in unavailable', e);
  }
  const res = await fetch('/api/auth/session', { credentials: 'same-origin' });
  if (res.ok) return ((mode = 'password'), true);
  return false;
}

/** Called after a successful POST /api/auth/login. */
export const markPasswordSignIn = () => {
  mode = 'password';
};

export async function signOut(): Promise<void> {
  if (mode === 'dev') return window.location.reload();
  if (mode === 'microsoft') return microsoftSignOut();
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }).catch(() => undefined);
  window.location.assign('/');
}

/** The API said the session is gone (expired, signed out elsewhere, password reset). */
export const SESSION_EXPIRED_EVENT = 'portal:session-expired';
