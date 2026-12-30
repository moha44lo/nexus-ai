-- Only additive; no changes to the original tables.
CREATE TABLE IF NOT EXISTS orbit_decisions (
  id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
  request_id TEXT NOT NULL UNIQUE, snapshot TEXT NOT NULL,
  selected TEXT NOT NULL CHECK(selected IN ('A','B')),
  source_id TEXT, source_at TEXT, review_on TEXT, created_at TEXT NOT NULL,
  outcome TEXT, outcome_at TEXT, PRIMARY KEY(id,revision)
);
CREATE INDEX IF NOT EXISTS idx_orbit_created ON orbit_decisions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orbit_source ON orbit_decisions(source_id);
CREATE TABLE IF NOT EXISTS orbit_usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL CHECK(calls>=0));
CREATE TABLE IF NOT EXISTS orbit_requests (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL);
