-- NEXUS Research Engine v1
-- Apply with: npx wrangler d1 migrations apply nexus --remote
CREATE TABLE IF NOT EXISTS research_sessions (
  id TEXT PRIMARY KEY,
  query TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('saved', 'review_required', 'archived')),
  source_count INTEGER NOT NULL DEFAULT 0,
  claim_count INTEGER NOT NULL DEFAULT 0,
  synthesis_status TEXT NOT NULL DEFAULT 'unavailable',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_research_sessions_updated ON research_sessions(updated_at DESC);

CREATE TABLE IF NOT EXISTS research_sources (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  original_id TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'unknown',
  fetched_at TEXT,
  published_at TEXT,
  freshness TEXT NOT NULL DEFAULT 'unknown',
  content TEXT NOT NULL DEFAULT '',
  content_truncated INTEGER NOT NULL DEFAULT 0 CHECK (content_truncated IN (0, 1)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES research_sessions(id) ON DELETE CASCADE,
  UNIQUE(session_id, canonical_url),
  UNIQUE(session_id, original_id)
);
CREATE INDEX IF NOT EXISTS idx_research_sources_session ON research_sources(session_id, created_at);

CREATE TABLE IF NOT EXISTS research_claims (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  original_id TEXT NOT NULL,
  claim_text TEXT NOT NULL,
  audit_status TEXT NOT NULL DEFAULT 'unsupported',
  created_at TEXT NOT NULL,
  FOREIGN KEY (session_id) REFERENCES research_sessions(id) ON DELETE CASCADE,
  UNIQUE(session_id, original_id)
);
CREATE INDEX IF NOT EXISTS idx_research_claims_session ON research_claims(session_id);

CREATE TABLE IF NOT EXISTS research_claim_evidence (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  relation TEXT NOT NULL CHECK (relation IN ('supports', 'contradicts')),
  quote TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'needs_review',
  FOREIGN KEY (claim_id) REFERENCES research_claims(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES research_sources(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_research_evidence_claim ON research_claim_evidence(claim_id);
CREATE INDEX IF NOT EXISTS idx_research_evidence_source ON research_claim_evidence(source_id);
