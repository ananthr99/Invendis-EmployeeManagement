// All dates are ISO strings (YYYY-MM-DD) handled in UTC so results never depend on the server time zone.

export type IsoDate = string;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function toDate(iso: IsoDate): Date {
  if (!ISO.test(iso)) throw new Error(`Invalid date: ${iso}`);
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso)
    throw new Error(`Invalid date: ${iso}`);
  return d;
}

export function toIso(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: IsoDate, n: number): IsoDate {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
}

export function dayOfWeek(iso: IsoDate): number {
  return toDate(iso).getUTCDay();
}

export function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

export function eachDay(from: IsoDate, to: IsoDate): IsoDate[] {
  const n = diffDays(from, to);
  if (n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

export function yearOf(iso: IsoDate): number {
  return Number(iso.slice(0, 4));
}
