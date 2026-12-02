-- Base layer: organisation

CREATE TABLE locations (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE departments (
  id   INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE employees (
  id                INTEGER PRIMARY KEY,              -- employee code
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name         TEXT NOT NULL,
  designation       TEXT,
  department_id     INTEGER REFERENCES departments(id),
  location_id       INTEGER REFERENCES locations(id),
  gender            TEXT CHECK (gender IN ('male', 'female', 'other')),
  employment_status TEXT NOT NULL DEFAULT 'probation' CHECK (employment_status IN ('probation', 'permanent', 'exited')),
  joined_on         TEXT NOT NULL,                    -- YYYY-MM-DD
  confirmed_on      TEXT,
  exited_on         TEXT,
  manager_id        INTEGER REFERENCES employees(id),
  hod_id            INTEGER REFERENCES employees(id),
  weekly_off        TEXT NOT NULL DEFAULT '0,6',      -- 0=Sun ... 6=Sat
  mobile            TEXT,
  personal_email    TEXT,
  emergency_name    TEXT,
  emergency_phone   TEXT,
  address           TEXT,
  blood_group       TEXT,
  photo_key         TEXT,
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Manager is derived (has direct reports); only these roles are assigned by hand
CREATE TABLE employee_roles (
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  role        TEXT NOT NULL CHECK (role IN ('hr', 'admin', 'management')),
  PRIMARY KEY (employee_id, role)
);

-- Policy layer

CREATE TABLE leave_types (
  code              TEXT PRIMARY KEY,                 -- CL, PL, ML, MAT
  name              TEXT NOT NULL,
  description       TEXT,
  day_unit          TEXT NOT NULL DEFAULT 'working' CHECK (day_unit IN ('working', 'calendar')),
  gender_only       TEXT CHECK (gender_only IN ('male', 'female')),
  allow_probation   INTEGER NOT NULL DEFAULT 1,
  annual_credit     REAL,                             -- e.g. CL 12
  monthly_quota     REAL,                             -- e.g. ML 1
  max_consecutive   REAL,
  advance_days      INTEGER NOT NULL DEFAULT 0,
  past_days         INTEGER,                          -- NULL = no past dates
  sandwich          INTEGER NOT NULL DEFAULT 1,
  half_day          INTEGER NOT NULL DEFAULT 1,
  allow_negative    INTEGER NOT NULL DEFAULT 0,
  carry_forward_cap REAL,                             -- NULL = lapses
  max_balance       REAL,
  approval_route    TEXT NOT NULL DEFAULT 'RM',       -- comma list of RM, HOD, HR
  active            INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE holidays (
  id           INTEGER PRIMARY KEY,
  holiday_date TEXT NOT NULL,
  year         INTEGER NOT NULL,
  name         TEXT NOT NULL,
  applies_all  INTEGER NOT NULL DEFAULT 1,
  UNIQUE (holiday_date, name)
);

CREATE TABLE holiday_locations (
  holiday_id  INTEGER NOT NULL REFERENCES holidays(id) ON DELETE CASCADE,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  PRIMARY KEY (holiday_id, location_id)
);

-- Transaction layer

CREATE TABLE leave_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id   INTEGER NOT NULL REFERENCES employees(id),
  leave_type    TEXT NOT NULL REFERENCES leave_types(code),
  from_date     TEXT NOT NULL,
  to_date       TEXT NOT NULL,
  from_half     TEXT NOT NULL DEFAULT 'full' CHECK (from_half IN ('full', 'second')),
  to_half       TEXT NOT NULL DEFAULT 'full' CHECK (to_half IN ('full', 'first')),
  days          REAL NOT NULL,
  reason        TEXT NOT NULL,
  contact_phone TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn', 'cancelled')),
  created_by    INTEGER NOT NULL REFERENCES employees(id),  -- differs from employee_id for apply-on-behalf
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at    TEXT
);

CREATE TABLE request_steps (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id  INTEGER NOT NULL REFERENCES leave_requests(id),
  seq         INTEGER NOT NULL,
  step_role   TEXT NOT NULL CHECK (step_role IN ('RM', 'HOD', 'HR', 'MGMT')),
  approver_id INTEGER REFERENCES employees(id),       -- NULL for HR = any HR user
  status      TEXT NOT NULL CHECK (status IN ('waiting', 'pending', 'approved', 'rejected', 'skipped')),
  acted_by    INTEGER REFERENCES employees(id),
  acted_at    TEXT,
  comment     TEXT,
  is_override INTEGER NOT NULL DEFAULT 0,
  UNIQUE (request_id, seq)
);

-- Signed days: credits positive, debits negative
CREATE TABLE leave_ledger (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  leave_type  TEXT NOT NULL REFERENCES leave_types(code),
  year        INTEGER NOT NULL,
  entry_date  TEXT NOT NULL,
  entry_type  TEXT NOT NULL CHECK (entry_type IN ('opening', 'credit', 'debit', 'adjustment', 'carry_forward', 'lapse', 'reversal')),
  days        REAL NOT NULL,
  request_id  INTEGER REFERENCES leave_requests(id),
  note        TEXT,
  created_by  INTEGER REFERENCES employees(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_outbox (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  event         TEXT NOT NULL,
  to_addresses  TEXT NOT NULL,                       -- comma separated
  subject       TEXT NOT NULL,
  html          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  attempts      INTEGER NOT NULL DEFAULT 0,
  last_error    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at       TEXT
);

CREATE TABLE audit_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL DEFAULT (datetime('now')),
  actor_id  INTEGER REFERENCES employees(id),
  action    TEXT NOT NULL,
  entity    TEXT NOT NULL,
  entity_id TEXT,
  detail    TEXT                                     -- JSON
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX ix_employees_manager ON employees(manager_id);
CREATE INDEX ix_employees_hod ON employees(hod_id);
CREATE INDEX ix_requests_employee ON leave_requests(employee_id, from_date);
CREATE INDEX ix_requests_status ON leave_requests(status);
CREATE INDEX ix_steps_request ON request_steps(request_id);
CREATE INDEX ix_steps_approver ON request_steps(approver_id, status);
CREATE INDEX ix_ledger_emp ON leave_ledger(employee_id, year, leave_type);
CREATE INDEX ix_holidays_year ON holidays(year);
CREATE INDEX ix_outbox_status ON email_outbox(status);

-- View layer

CREATE VIEW v_employee_roles AS
SELECT e.id AS employee_id, 'employee' AS role FROM employees e WHERE e.employment_status <> 'exited'
UNION
SELECT DISTINCT m.id, 'manager' FROM employees m
  JOIN employees r ON (r.manager_id = m.id OR r.hod_id = m.id) AND r.employment_status <> 'exited'
UNION
SELECT employee_id, role FROM employee_roles;

CREATE VIEW v_leave_balance AS
WITH l AS (
  SELECT employee_id, leave_type, year,
         SUM(CASE WHEN entry_type NOT IN ('debit', 'reversal') AND days > 0 THEN days ELSE 0 END) AS credited,
         -SUM(CASE WHEN entry_type IN ('debit', 'reversal') THEN days ELSE 0 END) AS used,
         SUM(days) AS net
  FROM leave_ledger
  GROUP BY employee_id, leave_type, year
),
p AS (
  SELECT employee_id, leave_type, CAST(substr(from_date, 1, 4) AS INTEGER) AS year, SUM(days) AS pending
  FROM leave_requests
  WHERE status = 'pending'
  GROUP BY employee_id, leave_type, year
)
SELECT l.employee_id, l.leave_type, l.year, l.credited, l.used,
       COALESCE(p.pending, 0) AS pending,
       l.net - COALESCE(p.pending, 0) AS available
FROM l
LEFT JOIN p ON p.employee_id = l.employee_id AND p.leave_type = l.leave_type AND p.year = l.year;

CREATE VIEW v_approval_queue AS
SELECT s.id AS step_id, s.request_id, s.seq, s.step_role, s.approver_id,
       r.employee_id, e.full_name, e.designation, d.name AS department,
       r.leave_type, r.from_date, r.to_date, r.days, r.reason, r.created_at
FROM request_steps s
JOIN leave_requests r ON r.id = s.request_id
JOIN employees e ON e.id = r.employee_id
LEFT JOIN departments d ON d.id = e.department_id
WHERE s.status = 'pending' AND r.status = 'pending';

CREATE VIEW v_team_calendar AS
SELECT r.id AS request_id, r.employee_id, e.full_name, e.department_id, e.location_id,
       e.manager_id, e.hod_id, r.leave_type, r.from_date, r.to_date, r.days, r.status
FROM leave_requests r
JOIN employees e ON e.id = r.employee_id
WHERE r.status IN ('pending', 'approved');
