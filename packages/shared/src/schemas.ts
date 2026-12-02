import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number');

const leaveBase = z.object({
  leaveType: z.string().min(1),
  from: isoDate,
  to: isoDate,
  fromHalf: z.enum(['full', 'second']),
  toHalf: z.enum(['full', 'first']),
});
const validRange = (v: { from: string; to: string }) => v.to >= v.from;
const rangeError = { message: '"To" must be on or after "From"', path: ['to'] };

export const leaveDraftSchema = leaveBase.refine(validRange, rangeError);

export const leaveApplySchema = leaveBase
  .extend({
    reason: z.string().trim().min(3, 'Give a short reason').max(1000),
    contactPhone: z.union([phone, z.literal('')]).optional(),
  })
  .refine(validRange, rangeError);

export const approvalActionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  comment: z.string().trim().max(1000).optional(),
  overrideReason: z.string().trim().min(5).max(500).optional(),
});

/** Optional profile field: a blank input ('' or spaces) means "clear it" and is stored as null. */
const clearable = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable().optional());

export const profileUpdateSchema = z.object({
  mobile: clearable(phone),
  personalEmail: clearable(z.email('Enter a valid email address')),
  emergencyName: clearable(z.string().trim().max(120)),
  emergencyPhone: clearable(phone),
  address: clearable(z.string().trim().max(500)),
  bloodGroup: clearable(z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])),
});

export const employeeUpsertSchema = z
  .object({
    id: z.number({ error: 'Enter the employee code' }).int().positive('Enter the employee code'),
    email: z.email('Enter a valid work email').trim().toLowerCase(),
    fullName: z.string().trim().min(2, 'Enter the full name').max(120),
    designation: z.string().trim().max(120).nullable(),
    departmentId: z.number().int().nullable(),
    locationId: z.number().int().nullable(),
    gender: z.enum(['male', 'female', 'other']).nullable(),
    employmentStatus: z.enum(['probation', 'permanent', 'exited']),
    joinedOn: isoDate,
    confirmedOn: isoDate.nullable(),
    exitedOn: isoDate.nullable(),
    managerId: z.number().int().nullable(),
    hodId: z.number().int().nullable(),
    weeklyOff: z.string().regex(/^[0-6](,[0-6])*$/, 'Pick at least one weekly off day'),
    roles: z.array(z.enum(['hr', 'admin', 'management'])).default([]),
  })
  .superRefine((e, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (e.managerId !== null && e.managerId === e.id)
      issue('managerId', 'An employee cannot report to themselves');
    if (e.hodId !== null && e.hodId === e.id) issue('hodId', 'An employee cannot be their own HOD');
    if (e.employmentStatus === 'exited' && !e.exitedOn) issue('exitedOn', 'Enter the exit date');
    if (e.employmentStatus !== 'exited' && e.exitedOn)
      issue('exitedOn', 'Clear the exit date, or set status to Exited');
    if (e.confirmedOn && e.confirmedOn < e.joinedOn)
      issue('confirmedOn', 'Must be on or after the joining date');
    if (e.exitedOn && e.exitedOn < e.joinedOn) issue('exitedOn', 'Must be on or after the joining date');
  });

export const holidaySchema = z.object({
  date: isoDate,
  name: z.string().trim().min(2, 'Enter the holiday name').max(80),
  locationIds: z.array(z.number().int()).default([]), // empty = all locations
});

// HR: leave ledger entries (credits, openings and manual corrections)
export const ledgerEntrySchema = z.object({
  employeeId: z.number().int().positive(),
  leaveType: z.string().min(1, 'Pick a leave type'),
  year: z.number().int().min(2000).max(2100),
  entryType: z.enum(['opening', 'credit', 'adjustment']),
  days: z
    .number({ error: 'Enter the number of days' })
    .refine((d) => d !== 0, 'Enter a non-zero number of days')
    .refine((d) => Math.abs(d) <= 366, 'Too many days')
    .refine((d) => Number.isInteger(d * 2), 'Use whole or half days (e.g. 1.5)'),
  note: z.string().trim().min(3, 'Say why (shown in the ledger)').max(300),
});

// Spreadsheet imports: rows are parsed in the browser and sent as strings (see imports.ts).
export const importRequestSchema = z.object({
  rows: z.array(z.record(z.string(), z.string().max(500))).max(2000),
  dryRun: z.boolean().default(true),
  year: z.number().int().optional(), // balances only
});

// Sign-in with email + password

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number');

export const loginSchema = z.object({
  email: z.email('Enter your work email').trim().toLowerCase(),
  password: z.string().min(1, 'Enter your password').max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.email('Enter your work email').trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20, 'This link is not valid').max(200),
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema,
});

export type LeaveDraft = z.infer<typeof leaveDraftSchema>;
export type LeaveApply = z.infer<typeof leaveApplySchema>;
export type ApprovalAction = z.infer<typeof approvalActionSchema>;
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
export type EmployeeUpsert = z.infer<typeof employeeUpsertSchema>;
export type HolidayInput = z.infer<typeof holidaySchema>;
export type LedgerEntryInput = z.infer<typeof ledgerEntrySchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
