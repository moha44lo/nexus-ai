CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT 'Neuer Chat', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL, created_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_conversations_updated ON conversations(updated_at DESC);

-- Semantic memory: only explicit user-approved facts are stored.
CREATE TABLE IF NOT EXISTS memory_facts (
  id TEXT PRIMARY KEY, fact TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'general',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_facts_category ON memory_facts(category);

-- Episodic memory and step-level audit history.
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY, conversation_id TEXT, task TEXT NOT NULL, goal TEXT, plan_json TEXT NOT NULL,
  status TEXT NOT NULL, summary TEXT, result_json TEXT, error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_created ON agent_runs(created_at DESC);
CREATE TABLE IF NOT EXISTS agent_run_steps (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL, step_id TEXT, tool TEXT, status TEXT NOT NULL,
  detail_json TEXT, created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_run_steps(run_id, created_at);

-- Procedural memory: reusable workflows.
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, version TEXT NOT NULL,
  definition_json TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, run_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- Schedule definitions; a cron trigger can execute due tasks.
CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, task TEXT NOT NULL, cron TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Europe/Zurich', interval_minutes INTEGER NOT NULL DEFAULT 60, enabled INTEGER NOT NULL DEFAULT 1,
  next_run_at TEXT, last_run_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- Login abuse protection: only a one-way hash of the client IP is stored.
CREATE TABLE IF NOT EXISTS login_attempts (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  blocked_until TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_updated ON login_attempts(updated_at);

-- Social autopilot: AI-generated content packages and a human-reviewed publishing queue.
CREATE TABLE IF NOT EXISTS social_posts (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('tiktok', 'instagram', 'youtube')),
  niche TEXT NOT NULL,
  objective TEXT NOT NULL DEFAULT 'growth',
  language TEXT NOT NULL DEFAULT 'de',
  title TEXT NOT NULL,
  hook TEXT NOT NULL,
  script TEXT NOT NULL,
  scenes_json TEXT NOT NULL DEFAULT '[]',
  caption TEXT NOT NULL,
  hashtags_json TEXT NOT NULL DEFAULT '[]',
  cta TEXT NOT NULL DEFAULT '',
  cover_text TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'queued', 'published', 'failed')),
  scheduled_for TEXT,
  published_at TEXT,
  provider_post_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  video_url TEXT,
  video_status TEXT,
  video_duration INTEGER,
  video_prompt TEXT,
  video_storage_key TEXT,
  video_bytes INTEGER,
  privacy_level TEXT DEFAULT 'SELF_ONLY',
  publish_status TEXT,
  publish_error TEXT,
  provider_video_id TEXT,
  published_url TEXT,
  approved_at TEXT,
  disable_comment INTEGER,
  disable_duet INTEGER,
  disable_stitch INTEGER
);
CREATE INDEX IF NOT EXISTS idx_social_posts_status_created ON social_posts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_platform ON social_posts(platform, created_at DESC);

CREATE TABLE IF NOT EXISTS social_accounts (
  platform TEXT PRIMARY KEY, open_id TEXT NOT NULL, username TEXT, display_name TEXT,
  access_token_encrypted TEXT NOT NULL, refresh_token_encrypted TEXT NOT NULL,
  access_expires_at TEXT, refresh_expires_at TEXT, scope TEXT,
  privacy_options_json TEXT DEFAULT '[]', creator_info_json TEXT, analytics_synced_at TEXT,
  connected_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS social_oauth_states (
  state TEXT PRIMARY KEY, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS social_analytics (
  video_id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0, comments INTEGER NOT NULL DEFAULT 0, shares INTEGER NOT NULL DEFAULT 0,
  video_created_at TEXT, fetched_at TEXT NOT NULL
);

-- NEXUS Cognitive Core: functional self-model, evidence journal and bounded research records.
CREATE TABLE IF NOT EXISTS cognitive_state (
  id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 1,
  self_model_json TEXT NOT NULL, world_model_json TEXT NOT NULL,
  attention_json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cognitive_events (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, payload_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cognitive_events_created ON cognitive_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cognitive_events_kind ON cognitive_events(kind, created_at DESC);
CREATE TABLE IF NOT EXISTS cognitive_hypotheses (
  id TEXT PRIMARY KEY, question TEXT NOT NULL, hypothesis TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.5 CHECK (confidence >= 0 AND confidence <= 1),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'supported', 'contradicted', 'inconclusive', 'archived')),
  evidence_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cognitive_hypotheses_updated ON cognitive_hypotheses(updated_at DESC);
CREATE TABLE IF NOT EXISTS cognitive_experiments (
  id TEXT PRIMARY KEY, hypothesis_id TEXT NOT NULL, title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('thought_experiment', 'offline_analysis', 'local_simulation')),
  design TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'running', 'completed', 'failed', 'review_required')),
  result_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  FOREIGN KEY (hypothesis_id) REFERENCES cognitive_hypotheses(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_cognitive_experiments_updated ON cognitive_experiments(updated_at DESC);
CREATE TABLE IF NOT EXISTS cognitive_improvement_proposals (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  area TEXT NOT NULL CHECK (area IN ('prompt', 'orchestration', 'memory', 'evaluation')),
  rationale TEXT NOT NULL, proposed_change TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved_for_human_implementation', 'rejected')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cognitive_improvements_updated ON cognitive_improvements(updated_at DESC);


-- NEXUS Research Engine: durable source provenance and claim audit snapshots.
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
