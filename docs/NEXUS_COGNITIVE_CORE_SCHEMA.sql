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
CREATE INDEX IF NOT EXISTS idx_cognitive_improvements_updated ON cognitive_improvement_proposals(updated_at DESC);
