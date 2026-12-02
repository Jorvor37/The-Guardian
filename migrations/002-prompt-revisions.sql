CREATE TABLE prompt_revisions (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL UNIQUE,
  parent_id TEXT REFERENCES prompt_revisions(id),
  source TEXT NOT NULL CHECK (source IN ('default', 'researcher', 'agent')),
  instruction_text TEXT NOT NULL,
  reason TEXT NOT NULL,
  run_id TEXT REFERENCES runs(id),
  created_at TEXT NOT NULL
);
INSERT INTO prompt_revisions(id,revision,parent_id,source,instruction_text,reason,created_at)
SELECT 'guardian-prompt-v1',1,NULL,
       CASE WHEN value IS NULL THEN 'default' ELSE 'researcher' END,
       COALESCE(value,'Repair the confirmed issue while preserving all stated requirements. Do not change tests, protected policy, or evaluation limits.'),
       CASE WHEN value IS NULL THEN 'Initial immutable instruction baseline.' ELSE 'Migrated current saved prompt draft.' END,
       strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM (SELECT (SELECT value FROM settings WHERE key='instruction_draft') AS value);
PRAGMA user_version = 2;
