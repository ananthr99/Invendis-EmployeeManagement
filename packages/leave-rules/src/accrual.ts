import { toDate, type IsoDate } from './dates';

export function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/**
 * Pro-rata annual credit for someone joining or confirmed during the leave year (Jan–Dec).
 * The month of the date counts if the date is on or before `cutoffDay`.
 * Example: 12 days, joined 13 Apr, cutoff 15 -> Apr..Dec = 9 months -> 9 days.
 */
export function prorateAnnual(
  annual: number,
  effectiveFrom: IsoDate,
  leaveYear: number,
  cutoffDay = 15,
  step = 0.5,
): {
  months: number;
  days: number;
} {
  const d = toDate(effectiveFrom);
  const year = d.getUTCFullYear();
  if (year < leaveYear) return { months: 12, days: annual };
  if (year > leaveYear) return { months: 0, days: 0 };
  const month = d.getUTCMonth(); // 0..11
  const months = 12 - month - (d.getUTCDate() > cutoffDay ? 1 : 0);
  return { months, days: roundTo((annual * months) / 12, step) };
}

/** PL earned: 1.5 days for each complete block of 20 days worked. */
export function plEarned(daysWorked: number, perBlock = 1.5, blockSize = 20): number {
  return Math.floor(Math.max(0, daysWorked) / blockSize) * perBlock;
}

export interface YearEndInput {
  clClosing: number;
  plClosing: number;
  daysWorked: number;
  onProbation: boolean;
  clAnnual?: number;
  plCarryCap?: number;
  plMaxBalance?: number;
}

export interface YearEndResult {
  clLapse: number;
  clOpening: number;
  plCarry: number;
  plLapse: number;
  plCredit: number;
  plOpening: number;
}

/** CL: closing lapses, negative resets, fresh credit unless on probation. PL: carry (capped), then credit up to max. */
export function yearEnd(i: YearEndInput): YearEndResult {
  const clAnnual = i.clAnnual ?? 12;
  const cap = i.plCarryCap ?? 45;
  const max = i.plMaxBalance ?? 45;
  const plCarry = Math.min(Math.max(0, i.plClosing), cap);
  const plCredit = Math.max(0, Math.min(plEarned(i.daysWorked), max - plCarry));
  return {
    clLapse: -i.clClosing,
    clOpening: i.onProbation ? 0 : clAnnual,
    plCarry,
    plLapse: plCarry - i.plClosing,
    plCredit,
    plOpening: plCarry + plCredit,
  };
}

/**
 * Working days between two dates (inclusive): excludes the employee's weekly offs and holidays.
 * Used for "days worked" in the PL accrual (working days minus approved leave).
 */
export function workingDays(
  from: IsoDate,
  to: IsoDate,
  weeklyOff: readonly number[],
  holidays: ReadonlySet<IsoDate>,
): number {
  if (to < from) return 0;
  const off = new Set(weeklyOff);
  let n = 0;
  for (let d = toDate(from); d <= toDate(to); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (!off.has(d.getUTCDay()) && !holidays.has(iso)) n++;
  }
  return n;
}
