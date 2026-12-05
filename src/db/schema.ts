// One database for the whole app. Events, recurring events and venues mirror the standardized workbook's
// columns one for one, so the CSV export and the workbook stay interchangeable.

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- kind: admin (email + password) | member (private link + phone number). One admin by design.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  pw_hash TEXT,
  phone_enc TEXT,
  phone_hash TEXT,
  phone_last4 TEXT,
  gmail_token_enc TEXT,
  gmail_address TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- A member's private sign-in link. Only a hash of the token is stored. Five wrong phone numbers lock it.
CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  lat REAL, lng REAL,
  wheelchair TEXT NOT NULL DEFAULT 'Unknown',
  never_accessible INTEGER NOT NULL DEFAULT 0,
  asl INTEGER NOT NULL DEFAULT 0,
  access_notes TEXT NOT NULL DEFAULT '',
  access_source TEXT NOT NULL DEFAULT '',
  access_checked TEXT NOT NULL DEFAULT '',
  metro TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- status: Found | Approved | Posted | Skipped. wheelchair: '' (use the venue) | Yes | Partial | No.
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL DEFAULT '',
  end TEXT NOT NULL DEFAULT '',
  time_note TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  venue_id TEXT NOT NULL DEFAULT '',
  location_text TEXT NOT NULL DEFAULT '',
  organizers TEXT NOT NULL DEFAULT '',
  cost_type TEXT NOT NULL DEFAULT '',
  cost_min REAL, cost_max REAL,
  registration TEXT NOT NULL DEFAULT '',
  cost_line TEXT NOT NULL DEFAULT '',
  benefits TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  trans_centered INTEGER NOT NULL DEFAULT 0,
  wheelchair TEXT NOT NULL DEFAULT '',
  asl INTEGER NOT NULL DEFAULT 0,
  masked INTEGER NOT NULL DEFAULT 0,
  virtual INTEGER NOT NULL DEFAULT 0,
  check_org INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Found',
  verified INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',
  access_notes TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS events_date ON events(date);

-- repeats: Weekly | Biweekly | Monthly | Varies. weeks: 'Every' | '1st, 3rd' | 'Last' | 'Varies'.
-- Biweekly needs anchor_date (any date it happened). always_include: the old "Include X" column.
CREATE TABLE IF NOT EXISTS recurring (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  repeats TEXT NOT NULL DEFAULT 'Weekly',
  weeks TEXT NOT NULL DEFAULT 'Every',
  day TEXT NOT NULL DEFAULT '',
  anchor_date TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL DEFAULT '',
  end TEXT NOT NULL DEFAULT '',
  time_note TEXT NOT NULL DEFAULT '',
  venue_id TEXT NOT NULL DEFAULT '',
  location_text TEXT NOT NULL DEFAULT '',
  organizers TEXT NOT NULL DEFAULT '',
  cost_line TEXT NOT NULL DEFAULT '',
  cost_type TEXT NOT NULL DEFAULT '',
  cost_min REAL, cost_max REAL,
  registration TEXT NOT NULL DEFAULT '',
  benefits TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  trans_centered INTEGER NOT NULL DEFAULT 0,
  wheelchair TEXT NOT NULL DEFAULT '',
  asl INTEGER NOT NULL DEFAULT 0,
  masked INTEGER NOT NULL DEFAULT 0,
  virtual INTEGER NOT NULL DEFAULT 0,
  check_org INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT '',
  always_include INTEGER NOT NULL DEFAULT 0,
  active TEXT NOT NULL DEFAULT 'Active',
  link TEXT NOT NULL DEFAULT '',
  access_notes TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organizers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  vetted INTEGER NOT NULL DEFAULT 1,
  check_day TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);

-- The weekly "Places to Check" sweep: which sources someone has looked at for a given roundup week.
CREATE TABLE IF NOT EXISTS source_checks (
  week_start TEXT NOT NULL,
  organizer_id TEXT NOT NULL,
  checked_by TEXT NOT NULL,
  checked_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (week_start, organizer_id)
);

CREATE TABLE IF NOT EXISTS review (
  id INTEGER PRIMARY KEY,
  area TEXT NOT NULL,
  item TEXT NOT NULL,
  problem TEXT NOT NULL,
  suggestion TEXT NOT NULL DEFAULT '',
  resolved INTEGER NOT NULL DEFAULT 0,
  resolved_by TEXT,
  resolved_at TEXT
);

-- One roundup per week (weeks start on Thursday). settings is JSON: theme, language, background, notes.
CREATE TABLE IF NOT EXISTS roundups (
  id INTEGER PRIMARY KEY,
  week_start TEXT NOT NULL UNIQUE,
  settings TEXT NOT NULL DEFAULT '{}',
  posted_at TEXT,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- item_key: an event id (E-00012) or a recurring occurrence (R-004@2026-07-14).
CREATE TABLE IF NOT EXISTS roundup_items (
  roundup_id INTEGER NOT NULL REFERENCES roundups(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (roundup_id, item_key)
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Public, read-only lists of events. The token is kept encrypted so its link can be copied again later.
CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  token_enc TEXT NOT NULL,
  title TEXT NOT NULL,
  items TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  revoked_at TEXT,
  views INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  to_email TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  actor TEXT NOT NULL,
  entity TEXT,
  action TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity, id);
`;
