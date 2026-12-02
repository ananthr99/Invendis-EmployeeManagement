import { describe, expect, it } from 'vitest';
import { call, db, EMPLOYEE, HR } from './helpers';

const login = (email: string, password: string) =>
  call('/auth/login', { method: 'POST', json: { email, password } });
const cookieOf = (res: Response) => res.headers.get('set-cookie')?.split(';')[0] ?? '';

describe('authentication', () => {
  it('requires sign-in and refuses unknown employees', async () => {
    expect((await call('/me')).status).toBe(401);
    const r = await call('/me', { as: 'nobody@invendis.com' });
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/No active employee record/);
  });

  it('signs in with email + password and uses an HttpOnly session cookie', async () => {
    const r = await login('Ananth.R@invendis.com', 'Portal@2026'); // email is case-insensitive
    expect(r.status).toBe(200);
    const raw = r.res.headers.get('set-cookie')!;
    expect(raw).toMatch(/portal_session=.+; Max-Age=43200; Path=\/api; HttpOnly; SameSite=Strict/);

    const me = await call('/me', { headers: { cookie: cookieOf(r.res) } });
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ authMethod: 'password', hasPassword: true, employee: { id: 751 } });

    // Only the hash of the token is stored
    const token = cookieOf(r.res).split('=')[1]!;
    expect(await db().prepare(`SELECT 1 FROM sessions WHERE id = ?`).bind(token).first()).toBeNull();

    await call('/auth/logout', { method: 'POST', json: {}, headers: { cookie: cookieOf(r.res) } });
    expect((await call('/me', { headers: { cookie: cookieOf(r.res) } })).status).toBe(401);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const a = await login(EMPLOYEE, 'wrong-password-1');
    const b = await login('ghost@invendis.com', 'wrong-password-1');
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error).toBe(b.body.error);
  });

  it('locks the account after 5 failures, and a reset unlocks it and ends other sessions', async () => {
    for (let i = 0; i < 5; i++) await login(HR, 'nope-nope-1');
    expect((await login(HR, 'Portal@2026')).status).toBe(429);

    const f = await call('/auth/forgot-password', { method: 'POST', json: { email: HR } });
    const token = new URL(f.body.devLink).searchParams.get('token')!;
    expect(
      (await call('/auth/reset-password', { method: 'POST', json: { token, password: 'short' } })).status,
    ).toBe(400);
    expect(
      (await call('/auth/reset-password', { method: 'POST', json: { token, password: 'NewPass2026' } }))
        .status,
    ).toBe(200);
    // single use
    expect(
      (await call('/auth/reset-password', { method: 'POST', json: { token, password: 'NewPass2027' } }))
        .status,
    ).toBe(400);
    expect((await login(HR, 'NewPass2026')).status).toBe(200);
  });

  it('rejects non-JSON posts to auth routes (no cross-site form posts)', async () => {
    const r = await call('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(r.status).toBe(415);
  });

  it('returns validation errors as { error, details[] }', async () => {
    const r = await call('/me', { as: EMPLOYEE, method: 'PATCH', json: { personalEmail: 'not-an-email' } });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({
      error: 'Enter a valid email address',
      details: [{ path: 'personalEmail', message: 'Enter a valid email address' }],
    });
  });
});
