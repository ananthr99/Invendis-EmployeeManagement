import { describe, expect, it } from 'vitest';
import { leaveApplySchema, profileUpdateSchema } from './schemas';

describe('profileUpdateSchema', () => {
  it('treats blank inputs as "clear the field"', () => {
    const r = profileUpdateSchema.parse({ personalEmail: '', mobile: '  ', bloodGroup: '' });
    expect(r).toEqual({ personalEmail: null, mobile: null, bloodGroup: null });
  });

  it('keeps fields that were not sent as undefined (not updated)', () => {
    expect(profileUpdateSchema.parse({ mobile: '98450 12345' })).toEqual({ mobile: '98450 12345' });
  });

  it('still rejects invalid values', () => {
    const r = profileUpdateSchema.safeParse({ personalEmail: 'not-an-email', mobile: 'abc' });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(['mobile', 'personalEmail']);
  });
});

describe('leaveApplySchema', () => {
  const base = { leaveType: 'CL', fromHalf: 'full', toHalf: 'full', reason: 'Family function' } as const;

  it('accepts a valid range', () => {
    expect(leaveApplySchema.safeParse({ ...base, from: '2026-12-21', to: '2026-12-22' }).success).toBe(true);
  });

  it('rejects "to" before "from" on the to field', () => {
    const r = leaveApplySchema.safeParse({ ...base, from: '2026-12-22', to: '2026-12-21' });
    expect(r.error?.issues[0]?.path).toEqual(['to']);
  });
});
