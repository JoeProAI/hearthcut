CREATE TABLE IF NOT EXISTS studio_accounts (workspace text PRIMARY KEY, state jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS studio_entries (
  id text PRIMARY KEY, workspace text NOT NULL REFERENCES studio_accounts,
  session_id text UNIQUE, entry jsonb NOT NULL, created_at timestamptz DEFAULT now()
);
ALTER TABLE studio_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_entries ENABLE ROW LEVEL SECURITY;
