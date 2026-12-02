import { dayOfWeek, eachDay, type IsoDate } from './dates';

export type DayUnit = 'working' | 'calendar';
export type FromHalf = 'full' | 'second';
export type ToHalf = 'full' | 'first';
export type DayKind = 'leave' | 'half' | 'weekly_off' | 'holiday' | 'sandwiched';

export interface DayCountInput {
  from: IsoDate;
  to: IsoDate;
  fromHalf?: FromHalf;
  toHalf?: ToHalf;
  unit: DayUnit;
  sandwich: boolean;
  weeklyOff: number[]; // 0 = Sunday ... 6 = Saturday
  holidays: ReadonlySet<IsoDate>;
}

export interface DayBreakdown {
  date: IsoDate;
  kind: DayKind;
  value: number;
}

export interface DayCountResult {
  days: number;
  breakdown: DayBreakdown[];
  startsOnNonWorkingDay: boolean;
  endsOnNonWorkingDay: boolean;
}

function isNonWorking(
  date: IsoDate,
  weeklyOff: number[],
  holidays: ReadonlySet<IsoDate>,
): 'holiday' | 'weekly_off' | null {
  if (holidays.has(date)) return 'holiday';
  if (weeklyOff.includes(dayOfWeek(date))) return 'weekly_off';
  return null;
}

/**
 * Counts leave days for a range.
 * Sandwich rule: a holiday or weekly off counts as leave only when it lies strictly between
 * two leave days of the same request. Non-working days at either end never count.
 */
export function countLeaveDays(input: DayCountInput): DayCountResult {
  const { from, to, unit, sandwich, weeklyOff, holidays } = input;
  const fromHalf = input.fromHalf ?? 'full';
  const toHalf = input.toHalf ?? 'full';
  const dates = eachDay(from, to);
  if (dates.length === 0) throw new Error('"to" date is before "from" date');

  const single = dates.length === 1;
  const fraction = (i: number): number => {
    if (single) return fromHalf === 'second' || toHalf === 'first' ? 0.5 : 1;
    if (i === 0 && fromHalf === 'second') return 0.5;
    if (i === dates.length - 1 && toHalf === 'first') return 0.5;
    return 1;
  };

  const kinds = dates.map((d) => (unit === 'calendar' ? null : isNonWorking(d, weeklyOff, holidays)));
  const firstWorking = kinds.findIndex((k) => k === null);
  const lastWorking = kinds.length - 1 - [...kinds].reverse().findIndex((k) => k === null);

  const breakdown: DayBreakdown[] = dates.map((date, i) => {
    const nonWorking = kinds[i];
    if (!nonWorking) {
      const value = fraction(i);
      return { date, kind: value < 1 ? 'half' : 'leave', value };
    }
    const inside = firstWorking !== -1 && i > firstWorking && i < lastWorking;
    if (sandwich && inside) return { date, kind: 'sandwiched', value: 1 };
    return { date, kind: nonWorking, value: 0 };
  });

  return {
    days: breakdown.reduce((sum, d) => sum + d.value, 0),
    breakdown,
    startsOnNonWorkingDay: kinds[0] !== null,
    endsOnNonWorkingDay: kinds[kinds.length - 1] !== null,
  };
}
