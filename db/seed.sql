-- Local/dev seed. Policies and 2026 holidays follow the current leave portal.
-- People with codes 900+ are demo accounts: replace with real data via HR import.

INSERT INTO locations (id, name) VALUES (1, 'Factory'), (2, 'R&D Centre'), (3, 'HQ');

INSERT INTO departments (id, name) VALUES
  (1, 'Hardware'), (2, 'Firmware'), (3, 'Software'), (4, 'Quality'), (5, 'Production'), (6, 'SCM'),
  (7, 'Sales'), (8, 'Finance'), (9, 'HR & Admin'), (10, 'Management'), (11, 'Application-RMS');

INSERT INTO leave_types (code, name, description, day_unit, gender_only, allow_probation, annual_credit, monthly_quota,
  max_consecutive, advance_days, past_days, sandwich, half_day, allow_negative, carry_forward_cap, max_balance, approval_route) VALUES
  ('CL', 'Casual Leave', '12 days credited on 1 Jan. Not for probationers; prorated on confirmation. No carry-forward, no encashment.',
   'working', NULL, 0, 12, NULL, 2, 0, 7, 1, 1, 1, NULL, NULL, 'RM'),
  ('PL', 'Earned Leave', '1.5 days for every 20 days worked in the previous year. Apply 7 days in advance. Carry forward capped at 45.',
   'working', NULL, 1, NULL, NULL, NULL, 7, NULL, 1, 1, 1, 45, 45, 'RM,HOD,HR'),
  ('ML', 'Menstrual Leave', '1 day per month for women employees. Unused day lapses at month end.',
   'working', 'female', 1, NULL, 1, 1, 0, 3, 0, 0, 0, NULL, NULL, 'RM'),
  ('MAT', 'Maternity Leave', 'Up to 26 weeks (182 calendar days) per event, as per the Maternity Benefit Act.',
   'calendar', 'female', 1, NULL, NULL, 182, 0, 30, 0, 0, 0, NULL, NULL, 'RM,HR');

INSERT INTO holidays (id, holiday_date, year, name, applies_all) VALUES
  (1, '2026-01-01', 2026, 'New Year', 1),
  (2, '2026-01-15', 2026, 'Makara Sankranti', 1),
  (3, '2026-01-26', 2026, 'Republic Day', 1),
  (4, '2026-03-19', 2026, 'Ugadi', 1),
  (5, '2026-05-01', 2026, 'May Day', 1),
  (6, '2026-08-15', 2026, 'Independence Day', 0),
  (7, '2026-09-14', 2026, 'Ganesh Chaturthi', 1),
  (8, '2026-10-02', 2026, 'Gandhi Jayanthi', 1),
  (9, '2026-10-20', 2026, 'Ayudhapooja', 1),
  (10, '2026-10-21', 2026, 'Vijayadashami', 1),
  (11, '2026-11-10', 2026, 'Deepavali', 1),
  (12, '2026-12-25', 2026, 'Christmas', 1);
INSERT INTO holiday_locations (holiday_id, location_id) VALUES (6, 1);

INSERT INTO employees (id, email, full_name, designation, department_id, location_id, gender, employment_status,
  joined_on, confirmed_on, manager_id, hod_id) VALUES
  (902, 'hod.demo@invendis.com', 'HOD Demo', 'Head of Department', 11, 2, 'male', 'permanent', '2020-01-06', '2020-07-06', NULL, NULL),
  (900, 'manager.demo@invendis.com', 'Manager Demo', 'Reporting Manager', 11, 2, 'male', 'permanent', '2021-03-01', '2021-09-01', 902, 902),
  (901, 'hr.demo@invendis.com', 'HR Demo', 'HR Executive', 9, 3, 'female', 'permanent', '2022-06-01', '2022-12-01', 902, NULL),
  (751, 'ananth.r@invendis.com', 'Ananth R', 'Business Analyst', 11, 2, 'male', 'permanent', '2026-04-13', '2026-04-13', 900, 902);

INSERT INTO employee_roles (employee_id, role) VALUES (901, 'hr'), (901, 'admin'), (902, 'management');

INSERT INTO leave_ledger (employee_id, leave_type, year, entry_date, entry_type, days, note, created_by) VALUES
  (751, 'CL', 2026, '2026-12-01', 'credit', 9, 'Pro-rata credit: 9 month(s) from 13-Apr-2026', 901),
  (751, 'PL', 2026, '2026-12-01', 'opening', 0, 'Opening balance (upload)', 901),
  (900, 'CL', 2026, '2026-01-01', 'credit', 12, 'Annual credit', 901),
  (900, 'PL', 2026, '2026-01-01', 'opening', 20, 'Opening balance (upload)', 901),
  (901, 'CL', 2026, '2026-01-01', 'credit', 12, 'Annual credit', 901),
  (901, 'ML', 2026, '2026-12-01', 'credit', 1, 'Monthly quota', 901),
  (902, 'CL', 2026, '2026-01-01', 'credit', 12, 'Annual credit', 901),
  (902, 'PL', 2026, '2026-01-01', 'opening', 30, 'Opening balance (upload)', 901);

INSERT INTO settings (key, value) VALUES
  ('org_name', 'Invendis Technologies'),
  ('hr_mailbox', 'hr-communication@invendis.com'),
  ('leave_year', '2026'),
  ('proration_cutoff_day', '15'),
  ('proration_rounding', '0.5'),
  ('reminder_after_working_days', '2');

-- Local only: every demo user can also sign in with email + password "Portal@2026".
INSERT INTO employee_credentials (employee_id, password_hash) VALUES
  (902, 'pbkdf2-sha256$100000$RX03B1PoJMl8KH+DN826UQ==$bWAhcRRzoQbQh8tLinQ1Q5eTSepyMnEt+248zuggNXk='),
  (900, 'pbkdf2-sha256$100000$Ncttoc6cbSqJjXeesFO2Rw==$nll1spoo9bVG1X9kD3mAOIcqsb2FgkCiCxPh2ktOPdI='),
  (901, 'pbkdf2-sha256$100000$SHjwvyz34kU0PTbPel1qBQ==$arLOQ/97noAmLJLp0mP579m9PjOAW0TTCHSK0btRY+A='),
  (751, 'pbkdf2-sha256$100000$qkP8qMj7vYt2CBWiZy9rpA==$iwGUvLOcNunc96y+DTtgmmV9Yp6hSZYM+A42chWE+nA=');
