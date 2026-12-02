import type { AccountInfo, PublicClientApplication } from '@azure/msal-browser';

/** Local only: act as a seeded employee without signing in. Ignored in production builds. */
export const devUser: string | null = import.meta.env.DEV ? import.meta.env.VITE_DEV_USER || null : null;

const clientId: string = import.meta.env.VITE_ENTRA_CLIENT_ID ?? '';
const tenantId: string = import.meta.env.VITE_ENTRA_TENANT_ID ?? '';
const isPlaceholder = (v: string) => !v || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(v);

/** False until real Entra IDs are set (VITE_ENTRA_*): the Microsoft button is then disabled. */
export const microsoftConfigured = !isPlaceholder(clientId) && !isPlaceholder(tenantId);
export const apiScopes = [`api://${clientId}/access_as_user`];

// MSAL is large; it's loaded only when Microsoft sign-in is configured and actually used.
let instance: Promise<PublicClientApplication> | null = null;
function msal(): Promise<PublicClientApplication> {
  instance ??= import('@azure/msal-browser').then(async ({ PublicClientApplication }) => {
    const app = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenantId}`,
        redirectUri: window.location.origin,
        postLogoutRedirectUri: window.location.origin,
      },
      cache: { cacheLocation: 'sessionStorage' },
    });
    await app.initialize();
    return app;
  });
  return instance;
}

/**
 * True if this tab may hold a Microsoft session, so MSAL is worth loading: either we're returning from the
 * Microsoft redirect (code/error in the hash or query), or MSAL's per-tab cache (sessionStorage) has entries.
 * Without either, MSAL would find no account anyway (same as before it was lazy-loaded).
 */
const mayHaveMicrosoftSession = () => {
  try {
    if (/[?#&](code|error)=/.test(window.location.href)) return true;
    return Object.keys(sessionStorage).some(
      (k) =>
        k.startsWith('msal.') || k.includes('login.microsoftonline.com') || k.includes('login.windows.net'),
    );
  } catch {
    return false;
  }
};

/** Completes a sign-in redirect if there is one. Returns true when a Microsoft account is signed in. */
export async function startMicrosoft(): Promise<boolean> {
  if (!microsoftConfigured || !mayHaveMicrosoftSession()) return false;
  const m = await msal();
  const result = await m.handleRedirectPromise();
  if (result?.account) m.setActiveAccount(result.account);
  return account(m) !== null;
}

function account(m: PublicClientApplication): AccountInfo | null {
  return m.getActiveAccount() ?? m.getAllAccounts()[0] ?? null;
}

export async function getMicrosoftToken(): Promise<string> {
  const m = await msal();
  const acc = account(m);
  if (!acc) throw new Error('Not signed in');
  try {
    return (await m.acquireTokenSilent({ scopes: apiScopes, account: acc })).accessToken;
  } catch {
    await m.acquireTokenRedirect({ scopes: apiScopes, account: acc });
    throw new Error('Redirecting to sign in');
  }
}

export const microsoftSignIn = async () =>
  (await msal()).loginRedirect({ scopes: apiScopes, prompt: 'select_account' });
export const microsoftSignOut = async () => (await msal()).logoutRedirect();
