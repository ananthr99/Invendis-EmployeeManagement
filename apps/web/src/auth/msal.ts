import { PublicClientApplication, type AccountInfo } from '@azure/msal-browser';

/** Local only: act as a seeded employee without Microsoft sign-in. Ignored in production builds. */
export const devUser: string | null = import.meta.env.DEV ? (import.meta.env.VITE_DEV_USER ?? null) : null;

const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID;
const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID;
export const apiScopes = [`api://${clientId}/access_as_user`];

let instance: PublicClientApplication | null = null;
export function msal(): PublicClientApplication {
  instance ??= new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      redirectUri: window.location.origin,
      postLogoutRedirectUri: window.location.origin,
    },
    cache: { cacheLocation: 'sessionStorage' },
  });
  return instance;
}

/** Initialises MSAL and completes a sign-in redirect. Returns true when someone is signed in. */
export async function startAuth(): Promise<boolean> {
  if (devUser) return true;
  const m = msal();
  await m.initialize();
  const result = await m.handleRedirectPromise();
  if (result?.account) m.setActiveAccount(result.account);
  return account() !== null;
}

export function account(): AccountInfo | null {
  const m = msal();
  return m.getActiveAccount() ?? m.getAllAccounts()[0] ?? null;
}

export async function getToken(): Promise<string> {
  const acc = account();
  if (!acc) throw new Error('Not signed in');
  try {
    return (await msal().acquireTokenSilent({ scopes: apiScopes, account: acc })).accessToken;
  } catch {
    await msal().acquireTokenRedirect({ scopes: apiScopes, account: acc });
    throw new Error('Redirecting to sign in');
  }
}

export const signIn = () => msal().loginRedirect({ scopes: apiScopes });
export const signOut = () => (devUser ? Promise.resolve(window.location.reload()) : msal().logoutRedirect());
