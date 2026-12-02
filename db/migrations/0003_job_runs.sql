-- One row per completed periodic job (year-end, monthly ML credit). The primary key makes a second run of the
-- same period fail, and it is inserted in the same batch as the ledger entries, so a run is all-or-nothing.
CREATE TABLE job_runs (
  job     TEXT NOT NULL,                     -- 'year-end', 'ml-monthly'
  period  TEXT NOT NULL,                     -- '2026' or '2026-12'
  ran_at  TEXT NOT NULL DEFAULT (datetime('now')),
  ran_by  INTEGER REFERENCES employees(id),  -- NULL = scheduled job
  summary TEXT,                              -- JSON
  PRIMARY KEY (job, period)
);
