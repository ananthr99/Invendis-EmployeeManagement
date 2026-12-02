import { diffDays, type IsoDate } from './dates';
import type { DayCountResult, DayUnit } from './dayCount';

export interface LeavePolicy {
  code: string;
  name: string;
  dayUnit: DayUnit;
  genderOnly: 'male' | 'female' | null;
  allowProbation: boolean;
  maxConsecutive: number | null;
  advanceDays: number;
  pastDays: number | null; // null = past dates not allowed
  sandwich: boolean;
  halfDay: boolean;
  allowNegative: boolean;
  approvalRoute: string; // e.g. 'RM,HOD,HR'
}

export interface PolicyCheckInput {
  policy: LeavePolicy;
  count: DayCountResult;
  from: IsoDate;
  today: IsoDate;
  usesHalfDay: boolean;
  employee: { gender: 'male' | 'female' | 'other' | null; onProbation: boolean };
  availableBefore: number | null; // null = no balance tracked (e.g. maternity)
  overlapsExisting: boolean;
}

export type Severity = 'block' | 'warn';
export interface PolicyIssue {
  code: string;
  severity: Severity;
  message: string;
}

export function checkPolicy(i: PolicyCheckInput): PolicyIssue[] {
  const { policy: p, count } = i;
  const issues: PolicyIssue[] = [];
  const block = (code: string, message: string) => issues.push({ code, severity: 'block', message });
  const warn = (code: string, message: string) => issues.push({ code, severity: 'warn', message });

  if (p.genderOnly && i.employee.gender !== p.genderOnly)
    block('gender', `${p.name} is not available for you.`);
  if (!p.allowProbation && i.employee.onProbation)
    block('probation', `${p.name} is not available during probation.`);
  if (i.usesHalfDay && !p.halfDay) block('half_day', `${p.name} cannot be taken as half days.`);
  if (count.days <= 0) block('zero_days', 'The selected dates contain no working days.');
  if (count.startsOnNonWorkingDay || count.endsOnNonWorkingDay)
    block('edge_non_working', 'Leave must start and end on a working day.');
  if (p.maxConsecutive !== null && count.days > p.maxConsecutive)
    block('max_consecutive', `${p.name} allows at most ${p.maxConsecutive} consecutive day(s).`);
  if (i.overlapsExisting) block('overlap', 'These dates overlap another pending or approved request.');

  const lead = diffDays(i.today, i.from);
  if (lead < 0) {
    if (p.pastDays === null) block('past', `${p.name} cannot be applied for past dates.`);
    else if (-lead > p.pastDays)
      block('past', `${p.name} can be applied at most ${p.pastDays} day(s) after the date.`);
  } else if (lead < p.advanceDays) {
    block('advance', `${p.name} must be applied ${p.advanceDays} day(s) in advance.`);
  }

  if (i.availableBefore !== null) {
    const after = i.availableBefore - count.days;
    if (after < 0 && !p.allowNegative)
      block('balance', `Not enough ${p.code} balance (${i.availableBefore} available).`);
    else if (after < 0)
      warn('negative_balance', `Balance will go to ${after}. It is reset to 0 at year-end.`);
  }
  return issues;
}

export const hasBlocking = (issues: PolicyIssue[]) => issues.some((x) => x.severity === 'block');
