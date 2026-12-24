CREATE TABLE IF NOT EXISTS chat_unanswered_logs (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',
  page_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_leads (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  organization TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
