import { escapeHtml } from '../lib/http';

interface Summary {
  employeeName: string;
  employeeId: number;
  leaveType: string;
  from: string;
  to: string;
  days: number;
  reason: string;
}

const fmt = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const period = (s: Summary) => (s.from === s.to ? fmt(s.from) : `${fmt(s.from)} to ${fmt(s.to)}`);

function layout(title: string, intro: string, s: Summary, link: string, linkLabel: string): string {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 12px;color:#5B6178">${k}</td><td style="padding:6px 12px">${escapeHtml(v)}</td></tr>`;
  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;color:#1B1F33">
<h2 style="color:#010199;margin:0 0 12px">${escapeHtml(title)}</h2>
<p>${escapeHtml(intro)}</p>
<table style="border-collapse:collapse;border:1px solid #E4E6EF;width:100%">
${row('Employee', `${s.employeeName} (${s.employeeId})`)}${row('Leave type', s.leaveType)}${row('Dates', period(s))}${row('Days', String(s.days))}${row('Reason', s.reason)}
</table>
<p style="margin-top:20px"><a href="${link}" style="background:#010199;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${escapeHtml(linkLabel)}</a></p>
<p style="color:#5B6178;font-size:12px">Automated message from the Invendis Employee Portal.</p></div>`;
}

export const subject = (event: string, s: Summary) =>
  `Leave ${event}: ${s.leaveType} – ${s.employeeName} (${s.employeeId}) – ${period(s)}`;

export const toApprover = (s: Summary, appUrl: string) =>
  layout(
    'Leave request waiting for you',
    `${s.employeeName} has requested leave.`,
    s,
    `${appUrl}/approvals`,
    'Review in portal',
  );

export const toEmployee = (s: Summary, appUrl: string, outcome: 'approved' | 'rejected', comment?: string) =>
  layout(
    `Your leave was ${outcome}`,
    comment ? `Comment: ${comment}` : `Your ${s.leaveType} request has been ${outcome}.`,
    s,
    `${appUrl}/leaves`,
    'View my leaves',
  );

export const withdrawn = (s: Summary, appUrl: string) =>
  layout(
    'Leave request withdrawn',
    `${s.employeeName} withdrew this request.`,
    s,
    `${appUrl}/approvals`,
    'Open portal',
  );

export type { Summary };

export const passwordLink = (name: string, link: string, purpose: 'setup' | 'reset', validHours: number) => {
  const title = purpose === 'setup' ? 'Set your portal password' : 'Reset your portal password';
  return `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;color:#1B1F33">
<h2 style="color:#010199;margin:0 0 12px">${escapeHtml(title)}</h2>
<p>Hi ${escapeHtml(name)},</p>
<p>${
    purpose === 'setup'
      ? 'Use the button below to choose a password for the Invendis Employee Portal. You can then sign in with your work email and password.'
      : 'We received a request to reset your Employee Portal password. If this was you, use the button below. If not, you can ignore this email.'
  }</p>
<p style="margin-top:20px"><a href="${escapeHtml(link)}" style="background:#010199;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${escapeHtml(title)}</a></p>
<p style="color:#5B6178;font-size:12px">This link works once and expires in ${validHours} hours. Automated message from the Invendis Employee Portal.</p></div>`;
};
