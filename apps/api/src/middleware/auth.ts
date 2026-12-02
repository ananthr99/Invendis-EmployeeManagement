import { createMiddleware } from 'hono/factory';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { can, type Permission } from '@portal/shared';
import type { AppEnv } from '../env';
import { fail } from '../lib/http';
import * as employees from '../repos/employees';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

async function verifyEntraToken(token: string, tenantId: string, clientId: string): Promise<JWTPayload> {
  jwks ??= createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`));
  const { payload } = await jwtVerify(token, jwks, {
    issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
    audience: [clientId, `api://${clientId}`],
  });
  if (payload.tid !== tenantId) fail(401, 'Wrong tenant');
  return payload;
}

function emailFrom(p: JWTPayload): string | null {
  const v = (p.email ?? p.preferred_username ?? p.upn) as string | undefined;
  return v ? v.toLowerCase() : null;
}

/**
 * Resolves the signed-in employee and their roles.
 * Local development only: the X-Dev-User header (an employee email) replaces the Entra token.
 */
export const authenticate = createMiddleware<AppEnv>(async (c, next) => {
  let email: string | null = null;
  const devUser = c.req.header('x-dev-user');

  if (devUser && c.env.ENVIRONMENT === 'local') {
    email = devUser.toLowerCase();
  } else {
    const auth = c.req.header('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) fail(401, 'Sign in required');
    try {
      email = emailFrom(await verifyEntraToken(token!, c.env.ENTRA_TENANT_ID, c.env.ENTRA_CLIENT_ID));
    } catch {
      fail(401, 'Invalid or expired sign-in');
    }
  }
  if (!email) fail(401, 'No email in token');

  const emp = await employees.findActiveByEmail(c.env.DB, email!);
  if (!emp) fail(403, 'No active employee record for this account. Contact HR.');
  const roles = await employees.rolesOf(c.env.DB, emp!.id);
  c.set('user', { ...emp!, roles });
  await next();
});

export const permit = (permission: Permission) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!can(c.get('user').roles, permission)) fail(403, 'You do not have access to this');
    await next();
  });
