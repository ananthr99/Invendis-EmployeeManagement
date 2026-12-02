import { PublicClientApplication, type AccountInfo } from '@azure/msal-browser';

/** Local only: act as a seeded employee without signing in. Ignored in production builds. */
export const devUser: string | null = import.meta.env.DEV ? import.meta.env.VITE_DEV_USER || null : null;

const clientId: string = import.meta.env.VITE_ENTRA_CLIENT_ID ?? '';
const tenantId: string = import.meta.env.VITE_ENTRA_TENANT_ID ?? '';
const isPlaceholder = (v: string) => !v || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(v);

/** False until real Entra IDs are set (VITE_ENTRA_*): the Microsoft button is then disabled. */
export const microsoftConfigured = !isPlaceholder(clientId) && !isPlaceholder(tenantId);
export const apiScopes = [`api://${clientId}/access_as_user`];

let instance: PublicClientApplication | null = null;
function msal(): PublicClientApplication {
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

/** Initialises MSAL and completes a sign-in redirect. Returns true when a Microsoft account is signed in. */
export async function startMicrosoft(): Promise<boolean> {
  if (!microsoftConfigured) return false;
  const m = msal();
  await m.initialize();
  const result = await m.handleRedirectPromise();
  if (result?.account) m.setActiveAccount(result.account);
  return account() !== null;
}

function account(): AccountInfo | null {
  const m = msal();
  return m.getActiveAccount() ?? m.getAllAccounts()[0] ?? null;
}

export async function getMicrosoftToken(): Promise<string> {
  const acc = account();
  if (!acc) throw new Error('Not signed in');
  try {
    return (await msal().acquireTokenSilent({ scopes: apiScopes, account: acc })).accessToken;
  } catch {
    await msal().acquireTokenRedirect({ scopes: apiScopes, account: acc });
    throw new Error('Redirecting to sign in');
  }
}

export const microsoftSignIn = async () => {
  await msal().initialize();
  await msal().loginRedirect({ scopes: apiScopes, prompt: 'select_account' });
};
export const microsoftSignOut = () => msal().logoutRedirect();
