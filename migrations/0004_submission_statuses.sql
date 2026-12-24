-- Allow recruitment status values (shortlisted, selected, rejected) in submissions.status
PRAGMA foreign_keys = OFF;

CREATE TABLE submissions_new (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL CHECK (source IN ('website','google_form')),
  type TEXT NOT NULL CHECK (type IN ('contact','sponsor','donate','registration')),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  organization TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  answers_json TEXT CHECK (answers_json IS NULL OR json_valid(answers_json)),
  consent INTEGER NOT NULL DEFAULT 0 CHECK (consent IN (0,1)),
  external_id TEXT,
  idempotency_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','shortlisted','selected','rejected','resolved','spam')),
  notes TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (source, idempotency_key),
  UNIQUE (source, external_id)
);

INSERT INTO submissions_new SELECT * FROM submissions;
DROP TABLE submissions;
ALTER TABLE submissions_new RENAME TO submissions;

CREATE INDEX IF NOT EXISTS submissions_created ON submissions(created_at DESC, id);
CREATE INDEX IF NOT EXISTS submissions_status_type ON submissions(status, type, created_at DESC);

PRAGMA foreign_keys = ON;
