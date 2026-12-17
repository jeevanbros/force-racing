-- Force Racing Native Bot App (replaces external Telegram dependency)
CREATE TABLE IF NOT EXISTS bot_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#ff1801',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  is_guest INTEGER NOT NULL DEFAULT 0 CHECK (is_guest IN (0,1)),
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES bot_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Force Racing Dispatch',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bot_threads_user ON bot_threads(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS bot_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES bot_threads(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('user','bot','system')),
  text TEXT NOT NULL,
  inline_keyboard TEXT,
  reply_keyboard TEXT,
  is_read INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bot_messages_thread ON bot_messages(thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS bot_user_states (
  user_id TEXT PRIMARY KEY REFERENCES bot_users(id) ON DELETE CASCADE,
  flow TEXT,
  step TEXT,
  data_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES bot_users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bot_push_user ON bot_push_subscriptions(user_id);
