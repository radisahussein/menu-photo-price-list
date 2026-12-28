-- Callers hold only SHA-256 hashes of their keys.
CREATE TABLE callers (
  key_hash TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);

-- One row per UTC day: units spent from the pool and public photos read.
CREATE TABLE daily (
  day TEXT PRIMARY KEY,
  units INTEGER NOT NULL DEFAULT 0,
  public_reads INTEGER NOT NULL DEFAULT 0
);

-- Hashed visitor address per day; rows from earlier days are deleted.
CREATE TABLE visitors (
  day TEXT NOT NULL,
  addr_hash TEXT NOT NULL,
  reads INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, addr_hash)
);

-- Counts and names only: no photo, item or price text. Column names follow OpenTelemetry GenAI attributes.
CREATE TABLE traces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  gen_ai_request_model TEXT,
  check_model TEXT,
  seconds REAL NOT NULL DEFAULT 0,
  gen_ai_usage_input_tokens INTEGER NOT NULL DEFAULT 0,
  gen_ai_usage_output_tokens INTEGER NOT NULL DEFAULT 0,
  units INTEGER NOT NULL DEFAULT 0,
  lines_found INTEGER NOT NULL DEFAULT 0,
  lines_confirmed INTEGER NOT NULL DEFAULT 0,
  retried INTEGER NOT NULL DEFAULT 0,
  caller_kind TEXT NOT NULL,
  error_kind TEXT
);
