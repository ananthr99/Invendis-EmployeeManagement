-- Email + password sign-in (alongside Microsoft Entra ID).
-- Passwords: PBKDF2-SHA256, stored as "pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>".
-- Session and reset tokens are random; only their SHA-256 (hex) is stored, so a DB leak can't be replayed.

CREATE TABLE employee_credentials (
  employee_id         INTEGER PRIMARY KEY REFERENCES employees(id),
  password_hash       TEXT NOT NULL,
  failed_attempts     INTEGER NOT NULL DEFAULT 0,
  locked_until        TEXT,                              -- datetime('now') format, UTC
  password_changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,                          -- sha256(token)
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  user_agent  TEXT
);
CREATE INDEX ix_sessions_employee ON sessions(employee_id);
CREATE INDEX ix_sessions_expires ON sessions(expires_at);

CREATE TABLE password_tokens (
  id          TEXT PRIMARY KEY,                          -- sha256(token)
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  purpose     TEXT NOT NULL CHECK (purpose IN ('setup', 'reset')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX ix_password_tokens_employee ON password_tokens(employee_id, created_at);
