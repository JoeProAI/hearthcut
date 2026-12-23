CREATE TABLE IF NOT EXISTS studio_accounts (workspace text PRIMARY KEY, state jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS studio_entries (
  id text PRIMARY KEY, workspace text NOT NULL REFERENCES studio_accounts,
  session_id text UNIQUE, entry jsonb NOT NULL, created_at timestamptz DEFAULT now()
);
ALTER TABLE studio_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_entries ENABLE ROW LEVEL SECURITY;

-- Reservations and wallet debits commit together. Refunded attempts still count for rate limits.
CREATE TABLE IF NOT EXISTS studio_free_claims (
  job text PRIMARY KEY, workspace text NOT NULL REFERENCES studio_accounts,
  ip_hash text NOT NULL, credits integer NOT NULL CHECK (credits > 0),
  claimed_at timestamptz NOT NULL, refunded boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS studio_claim_time ON studio_free_claims (claimed_at);
ALTER TABLE studio_free_claims ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS studio_renders (
 id uuid PRIMARY KEY, workspace text NOT NULL, action text NOT NULL,
 output text NOT NULL, stage text NOT NULL DEFAULT 'Queued',
 created_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz, UNIQUE(workspace,id)
);
CREATE INDEX IF NOT EXISTS studio_renders_owner ON studio_renders(workspace,created_at DESC);
ALTER TABLE studio_renders ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS studio_song_jobs (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE studio_song_jobs ENABLE ROW LEVEL SECURITY;
