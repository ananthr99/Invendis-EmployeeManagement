// Which sign-in method this tab is using, and the matching sign-in/out actions.
//   dev       : local only, VITE_DEV_USER sent as X-Dev-User
//   microsoft : MSAL access token sent as Authorization: Bearer
//   password  : HttpOnly session cookie set by POST /api/auth/login (sent automatically)
import type { AuthMethod } from '@portal/shared';
import { devUser, microsoftSignOut, startMicrosoft } from './msal';

let mode: AuthMethod | null = null;
export const authMode = () => mode;

/** Runs once on load. Returns true when someone is signed in by any method. */
// Local dev: after "Sign out", stop auto-signing in as VITE_DEV_USER in this tab, so the sign-in page shows.
const DEV_SIGNED_OUT = 'portal.devSignedOut';
const devSignedOut = () => {
  try {
    return sessionStorage.getItem(DEV_SIGNED_OUT) === '1';
  } catch {
    return false;
  }
};

/** Local dev only: the dev user to offer on the sign-in page after signing out (null otherwise). */
export const devUserAvailable = () => (devUser && devSignedOut() ? devUser : null);

/** Local dev only: go back to acting as VITE_DEV_USER. */
export function continueAsDevUser() {
  try {
    sessionStorage.removeItem(DEV_SIGNED_OUT);
  } catch {
    /* ignore */
  }
  window.location.assign('/');
}

export async function startAuth(): Promise<boolean> {
  if (devUser && !devSignedOut()) return ((mode = 'dev'), true);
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
  if (mode === 'dev') {
    try {
      sessionStorage.setItem(DEV_SIGNED_OUT, '1');
    } catch {
      /* ignore */
    }
    return window.location.assign('/');
  }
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
