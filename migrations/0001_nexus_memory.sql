-- NEXUS hybrid foundation: durable memory, tasks, agent runs, skills and audit.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nexus_memories (
  id TEXT PRIMARY KEY,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('working','episodic','semantic','procedural','strategic')),
  content TEXT NOT NULL,
  source TEXT,
  confidence REAL NOT NULL DEFAULT 0.5 CHECK (confidence >= 0 AND confidence <= 1),
  importance INTEGER NOT NULL DEFAULT 1 CHECK (importance BETWEEN 1 AND 5),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_nexus_memories_type ON nexus_memories(memory_type);
CREATE INDEX IF NOT EXISTS idx_nexus_memories_updated ON nexus_memories(updated_at);

CREATE TABLE IF NOT EXISTS nexus_tasks (
  id TEXT PRIMARY KEY,
  goal TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','planning','running','waiting_approval','completed','failed','cancelled')),
  plan_json TEXT,
  result_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_nexus_tasks_status ON nexus_tasks(status);

CREATE TABLE IF NOT EXISTS nexus_agent_runs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES nexus_tasks(id),
  agent_name TEXT NOT NULL,
  status TEXT NOT NULL,
  input_json TEXT,
  output_json TEXT,
  verification_json TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_nexus_agent_runs_task ON nexus_agent_runs(task_id);

CREATE TABLE IF NOT EXISTS nexus_skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  definition_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','testing','approved','disabled')),
  verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nexus_learning_events (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES nexus_tasks(id),
  event_type TEXT NOT NULL,
  observation TEXT NOT NULL,
  outcome TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS nexus_audit_log (
  id TEXT PRIMARY KEY,
  task_id TEXT,
  event TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexus_audit_task ON nexus_audit_log(task_id, created_at);
