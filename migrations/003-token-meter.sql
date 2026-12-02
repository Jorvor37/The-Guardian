CREATE TABLE token_meter_tests (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'interrupted')),
  synthetic INTEGER NOT NULL DEFAULT 1 CHECK (synthetic = 1),
  model_key TEXT NOT NULL,
  model TEXT NOT NULL,
  usage_source TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  total_tokens INTEGER,
  budget_limit INTEGER,
  budget_used INTEGER,
  budget_remaining INTEGER,
  budget_gate_verified INTEGER NOT NULL DEFAULT 0 CHECK (budget_gate_verified IN (0, 1)),
  ledger_call_id INTEGER,
  response_preview TEXT,
  error TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX token_meter_tests_started ON token_meter_tests(started_at DESC);
UPDATE token_meter_tests SET status='interrupted', finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  error='Guardian restarted before the synthetic token-meter check completed.'
WHERE status='running';
PRAGMA user_version = 3;
