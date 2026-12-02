import { describe, expect, it } from 'vitest';
import { mapRows, normalizeDate, parseWeeklyOff, weeklyOffNames } from './imports';

describe('normalizeDate', () => {
  it.each([
    ['2026-04-13', '2026-04-13'],
    ['2026-4-3', '2026-04-03'],
    ['13-04-2026', '2026-04-13'],
    ['13/04/2026', '2026-04-13'],
    ['13.04.2026', '2026-04-13'],
    ['13-Apr-2026', '2026-04-13'],
    ['13 April 2026', '2026-04-13'],
    ['46125', '2026-04-13'], // Excel serial
    ['46125.75', '2026-04-13'], // serial with a time
  ])('%s → %s', (input, out) => expect(normalizeDate(input)).toBe(out));

  it.each(['', '31-02-2026', '2026-13-01', 'yesterday', '13-Foo-2026'])('rejects %j', (input) =>
    expect(normalizeDate(input)).toBeNull(),
  );
});

describe('parseWeeklyOff', () => {
  it('reads names, numbers and blanks', () => {
    expect(parseWeeklyOff('Sat, Sun')).toBe('0,6');
    expect(parseWeeklyOff('Saturday and Sunday')).toBe('0,6');
    expect(parseWeeklyOff('0,6')).toBe('0,6');
    expect(parseWeeklyOff('Sun')).toBe('0');
    expect(parseWeeklyOff('')).toBe('0,6');
    expect(parseWeeklyOff('Funday')).toBeNull();
  });
  it('round-trips with weeklyOffNames', () => expect(parseWeeklyOff(weeklyOffNames('0,6'))).toBe('0,6'));
});

describe('mapRows', () => {
  it('matches headers by alias, ignoring case/spacing, and drops blank lines', () => {
    const r = mapRows('employees', [
      {
        'Emp Code': 1001,
        NAME: ' Priya ',
        'E-mail ID': 'p@x.com',
        DOJ: '01-06-2026',
        Status: 'Probation',
        Extra: 'x',
      },
      { 'Emp Code': '', NAME: '', 'E-mail ID': '', DOJ: '', Status: '' },
    ]);
    expect(r.rows).toEqual([
      {
        id: '1001',
        fullName: 'Priya',
        email: 'p@x.com',
        joinedOn: '01-06-2026',
        employmentStatus: 'Probation',
      },
    ]);
    expect(r.missing).toEqual([]);
    expect(r.unknown).toEqual(['Extra']);
  });

  it('reports missing required columns', () => {
    expect(mapRows('holidays', [{ Date: '2027-01-01' }]).missing).toEqual(['Holiday']);
  });
});
