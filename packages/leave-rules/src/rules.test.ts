import { describe, expect, it } from 'vitest';
import {
  buildRoute,
  checkPolicy,
  countLeaveDays,
  hasBlocking,
  plEarned,
  prorateAnnual,
  workingDays,
  yearEnd,
  type LeavePolicy,
} from './index';

const holidays2026 = new Set(['2026-12-25', '2026-11-10', '2026-10-20', '2026-10-21']);
const satSun = [0, 6];
const working = (from: string, to: string, extra: Partial<Parameters<typeof countLeaveDays>[0]> = {}) =>
  countLeaveDays({
    from,
    to,
    unit: 'working',
    sandwich: true,
    weeklyOff: satSun,
    holidays: holidays2026,
    ...extra,
  });

describe('countLeaveDays', () => {
  it('counts a plain Mon–Fri week', () => {
    expect(working('2026-12-14', '2026-12-18').days).toBe(5);
  });

  it('sandwiches a weekend between two leave days', () => {
    const r = working('2026-12-11', '2026-12-14');
    expect(r.days).toBe(4);
    expect(r.breakdown.map((d) => d.kind)).toEqual(['leave', 'sandwiched', 'sandwiched', 'leave']);
  });

  it('sandwiches a holiday and weekend (Thu 24 – Mon 28 Dec)', () => {
    expect(working('2026-12-24', '2026-12-28').days).toBe(5);
  });

  it('does not sandwich when the rule is off', () => {
    expect(working('2026-12-24', '2026-12-28', { sandwich: false }).days).toBe(2);
  });

  it('flags a request that starts on a holiday (25–28 Dec)', () => {
    const r = working('2026-12-25', '2026-12-28');
    expect(r.startsOnNonWorkingDay).toBe(true);
    expect(r.days).toBe(1);
  });

  it('handles half days', () => {
    expect(working('2026-12-14', '2026-12-15', { fromHalf: 'second' }).days).toBe(1.5);
    expect(working('2026-12-14', '2026-12-14', { toHalf: 'first' }).days).toBe(0.5);
  });

  it('counts calendar days for maternity', () => {
    const r = countLeaveDays({
      from: '2026-01-05',
      to: '2026-07-05',
      unit: 'calendar',
      sandwich: false,
      weeklyOff: satSun,
      holidays: holidays2026,
    });
    expect(r.days).toBe(182);
  });

  it('rejects an inverted range', () => {
    expect(() => working('2026-12-15', '2026-12-14')).toThrow();
  });
});

describe('prorateAnnual', () => {
  it('joined 13 Apr 2026 -> 9 months, 9 CL', () => {
    expect(prorateAnnual(12, '2026-04-13', 2026)).toEqual({ months: 9, days: 9 });
  });
  it('confirmed 20 Jul -> Aug–Dec, 10 Jul -> Jul–Dec', () => {
    expect(prorateAnnual(12, '2026-07-20', 2026).months).toBe(5);
    expect(prorateAnnual(12, '2026-07-10', 2026).months).toBe(6);
  });
  it('earlier year -> full credit', () => {
    expect(prorateAnnual(12, '2024-03-01', 2026).days).toBe(12);
  });
});

describe('PL accrual and year-end', () => {
  it('1.5 days per complete 20 days worked', () => {
    expect(plEarned(250)).toBe(18);
    expect(plEarned(19)).toBe(0);
  });
  it('caps carry + credit at 45 (closing 37, 250 days -> +8)', () => {
    expect(yearEnd({ clClosing: 12, plClosing: 37, daysWorked: 250, onProbation: false })).toMatchObject({
      clOpening: 12,
      plCarry: 37,
      plCredit: 8,
      plOpening: 45,
    });
  });
  it('no credit when already at cap (closing 45, 301 days)', () => {
    expect(yearEnd({ clClosing: 12, plClosing: 45, daysWorked: 301, onProbation: false }).plCredit).toBe(0);
  });
  it('resets negative balances and gives no CL on probation', () => {
    const r = yearEnd({ clClosing: -1, plClosing: -1, daysWorked: 248, onProbation: true });
    expect(r).toMatchObject({ clOpening: 0, plCarry: 0, plCredit: 18, plOpening: 18 });
  });
});

describe('buildRoute', () => {
  it('RM -> HOD -> HR', () => {
    expect(
      buildRoute('RM,HOD,HR', { managerId: 900, hodId: 902 }).map((s) => [s.role, s.approverId, s.status]),
    ).toEqual([
      ['RM', 900, 'pending'],
      ['HOD', 902, 'waiting'],
      ['HR', null, 'waiting'],
    ]);
  });
  it('skips HOD when missing or the same person as RM', () => {
    expect(buildRoute('RM,HOD,HR', { managerId: 900, hodId: null }).map((s) => s.role)).toEqual(['RM', 'HR']);
    expect(buildRoute('RM,HOD,HR', { managerId: 900, hodId: 900 }).map((s) => s.role)).toEqual(['RM', 'HR']);
  });
  it('falls back to HR when nobody can approve', () => {
    expect(buildRoute('RM', { managerId: null, hodId: null }).map((s) => s.role)).toEqual(['HR']);
  });
});

describe('checkPolicy', () => {
  const CL: LeavePolicy = {
    code: 'CL',
    name: 'Casual Leave',
    dayUnit: 'working',
    genderOnly: null,
    allowProbation: false,
    maxConsecutive: 2,
    advanceDays: 0,
    pastDays: 7,
    sandwich: true,
    halfDay: true,
    allowNegative: true,
    approvalRoute: 'RM',
  };
  const base = {
    policy: CL,
    today: '2026-12-02',
    usesHalfDay: false,
    overlapsExisting: false,
    employee: { gender: 'male' as const, onProbation: false },
    availableBefore: 9,
  };

  it('passes a 2-day CL', () => {
    expect(checkPolicy({ ...base, from: '2026-12-14', count: working('2026-12-14', '2026-12-15') })).toEqual(
      [],
    );
  });
  it('blocks 3 consecutive CL days', () => {
    const issues = checkPolicy({ ...base, from: '2026-12-14', count: working('2026-12-14', '2026-12-16') });
    expect(issues.map((x) => x.code)).toContain('max_consecutive');
  });
  it('blocks CL on probation', () => {
    const issues = checkPolicy({
      ...base,
      employee: { gender: 'male', onProbation: true },
      from: '2026-12-14',
      count: working('2026-12-14', '2026-12-14'),
    });
    expect(hasBlocking(issues)).toBe(true);
  });
  it('warns, not blocks, on a negative balance when allowed', () => {
    const issues = checkPolicy({
      ...base,
      availableBefore: 0,
      from: '2026-12-14',
      count: working('2026-12-14', '2026-12-14'),
    });
    expect(issues).toEqual([expect.objectContaining({ code: 'negative_balance', severity: 'warn' })]);
  });
  it('blocks PL without 7 days notice', () => {
    const PL = {
      ...CL,
      code: 'PL',
      name: 'Earned Leave',
      allowProbation: true,
      maxConsecutive: null,
      advanceDays: 7,
      pastDays: null,
    };
    const issues = checkPolicy({
      ...base,
      policy: PL,
      from: '2026-12-04',
      count: working('2026-12-04', '2026-12-04'),
    });
    expect(issues.map((x) => x.code)).toContain('advance');
  });
});

describe('workingDays', () => {
  it('Dec 2026 with Sat/Sun off and Christmas: 23 weekdays - 1 holiday = 22', () => {
    expect(workingDays('2026-12-01', '2026-12-31', satSun, new Set(['2026-12-25']))).toBe(22);
  });
  it('whole 2026, Sat/Sun off, no holidays: 261', () => {
    expect(workingDays('2026-01-01', '2026-12-31', satSun, new Set())).toBe(261);
  });
  it('Sunday-only weekly off counts Saturdays', () => {
    expect(workingDays('2026-12-05', '2026-12-06', [0], new Set())).toBe(1);
  });
  it('empty when the range is reversed', () => {
    expect(workingDays('2026-12-02', '2026-12-01', satSun, new Set())).toBe(0);
  });
});
