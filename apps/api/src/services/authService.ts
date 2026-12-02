import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppEnv, Env } from '../env';
import { burnPasswordCheck, hashPassword, randomToken, sha256Hex, verifyPassword } from '../lib/crypto';
import { fail } from '../lib/http';
import * as auth from '../repos/auth';
import { auditStmt, emailStmt } from '../repos/outbox';
import * as emails from './emails';

export const SESSION_COOKIE = 'portal_session';
const SESSION_HOURS = 12;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const LINK_HOURS = { setup: 72, reset: 1 } as const;
const LINK_COOLDOWN_MINUTES = 2;

const BAD_LOGIN = 'Email or password is incorrect';

/** Session id hash from the request cookie, or null. */
export async function sessionIdHash(c: Context<AppEnv>): Promise<string | null> {
  const token = getCookie(c, SESSION_COOKIE);
  return token ? sha256Hex(token) : null;
}

export async function login(c: Context<AppEnv>, email: string, password: string): Promise<void> {
  const db = c.env.DB;
  const row = await auth.credentialsByEmail(db, email);
  if (!row?.passwordHash) {
    await burnPasswordCheck(password);
    fail(401, BAD_LOGIN);
  }
  const r = row!;
  if (r.lockedUntil && r.lockedUntil > sqlNow())
    fail(429, `Too many attempts. Try again after ${LOCK_MINUTES} minutes, or reset your password.`);

  if (!(await verifyPassword(password, r.passwordHash!))) {
    await db.batch([
      auth.recordFailureStmt(db, r.employeeId, MAX_ATTEMPTS, LOCK_MINUTES),
      auditStmt(db, r.employeeId, 'auth.login-failed', 'employee', r.employeeId),
    ]);
    fail(401, BAD_LOGIN);
  }

  const token = randomToken();
  await db.batch([
    auth.clearFailuresStmt(db, r.employeeId),
    auth.createSessionStmt(
      db,
      await sha256Hex(token),
      r.employeeId,
      SESSION_HOURS,
      c.req.header('user-agent') ?? null,
    ),
    auditStmt(db, r.employeeId, 'auth.login', 'employee', r.employeeId, { method: 'password' }),
  ]);
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: c.env.ENVIRONMENT !== 'local',
    sameSite: 'Strict',
    path: '/api',
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function logout(c: Context<AppEnv>): Promise<void> {
  const id = await sessionIdHash(c);
  if (id) await auth.deleteSessionStmt(c.env.DB, id).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/api' });
}

/**
 * Queues a one-time "set/reset password" email. Returns the link only in local development
 * (where emails are not sent) so the flow can be tested.
 */
export async function sendPasswordLink(
  env: Env,
  employee: { employeeId: number; email: string; fullName: string; hasPassword: boolean },
  actorId: number,
): Promise<string | undefined> {
  const db = env.DB;
  if (await auth.recentTokenExists(db, employee.employeeId, LINK_COOLDOWN_MINUTES)) return undefined;
  const purpose = employee.hasPassword ? 'reset' : 'setup';
  const hours = LINK_HOURS[purpose];
  const token = randomToken();
  const link = `${env.APP_URL}/reset-password?token=${token}`;
  await db.batch([
    auth.createTokenStmt(db, await sha256Hex(token), employee.employeeId, purpose, hours),
    emailStmt(
      db,
      `password-${purpose}`,
      [employee.email],
      purpose === 'setup' ? 'Set your Employee Portal password' : 'Reset your Employee Portal password',
      emails.passwordLink(employee.fullName, link, purpose, hours),
    ),
    auditStmt(db, actorId, `auth.password-link.${purpose}`, 'employee', employee.employeeId),
  ]);
  return env.ENVIRONMENT === 'local' ? link : undefined;
}

export async function forgotPassword(env: Env, email: string): Promise<string | undefined> {
  const row = await auth.credentialsByEmail(env.DB, email);
  if (!row) return undefined; // same response either way: don't reveal who has an account
  return sendPasswordLink(env, { ...row, hasPassword: !!row.passwordHash }, row.employeeId);
}

export async function resetPassword(env: Env, token: string, password: string): Promise<void> {
  const db = env.DB;
  const id = await sha256Hex(token);
  const t = await auth.liveToken(db, id);
  if (!t) fail(400, 'This link has expired or was already used. Request a new one.');
  const [used] = await db.batch([
    auth.useTokenStmt(db, id),
    auth.setPasswordStmt(db, t!.employeeId, await hashPassword(password)),
    auth.expireTokensStmt(db, t!.employeeId),
    auth.deleteSessionsStmt(db, t!.employeeId),
    auditStmt(db, t!.employeeId, `auth.password-${t!.purpose}`, 'employee', t!.employeeId),
  ]);
  // A batch is one transaction; if the token was used concurrently the first UPDATE changed nothing.
  if (!used?.meta.changes) fail(400, 'This link has expired or was already used. Request a new one.');
}

export async function changePassword(
  c: Context<AppEnv>,
  currentPassword: string | undefined,
  newPassword: string,
): Promise<void> {
  const db = c.env.DB;
  const user = c.get('user');
  const existing = await auth.passwordHashOf(db, user.id);
  // Someone signed in with a password must prove they know it. Microsoft sign-in is already strong
  // authentication, so those users may set a first password (or a new one) without it.
  if (existing && c.get('authMethod') === 'password') {
    if (!currentPassword || !(await verifyPassword(currentPassword, existing)))
      fail(400, 'Your current password is incorrect', [
        { path: 'currentPassword', message: 'Incorrect password' },
      ]);
  }
  await db.batch([
    auth.setPasswordStmt(db, user.id, await hashPassword(newPassword)),
    auth.expireTokensStmt(db, user.id),
    auth.deleteSessionsStmt(db, user.id, await sessionIdHash(c)), // sign out other devices
    auditStmt(db, user.id, existing ? 'auth.password-changed' : 'auth.password-set', 'employee', user.id),
  ]);
}

const sqlNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
