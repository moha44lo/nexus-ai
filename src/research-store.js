const MAX_RUNS_PAGE = 50;
const MAX_TITLE = 240;
const MAX_QUERY = 2000;
const MAX_SUMMARY = 12000;
const MAX_JSON = 180000;

function boundedText(value, max) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function safeJson(value, max = MAX_JSON) {
  const encoded = JSON.stringify(value ?? null);
  if (encoded.length > max) throw new Error("Research payload exceeds the storage limit.");
  return encoded;
}
function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1 binding is required.");
}
function normalizeRun(input = {}) {
  const id = boundedText(input.id, 100);
  if (!id) throw new TypeError("Research run id is required.");
  const registry = input.registry && typeof input.registry === "object" ? input.registry : { sources: [] };
  const audit = input.audit && typeof input.audit === "object" ? input.audit : { claims: [] };
  const sources = Array.isArray(registry.sources) ? registry.sources.slice(0, 30) : [];
  const claims = Array.isArray(audit.claims) ? audit.claims.slice(0, 100) : [];
  const createdAt = boundedText(input.createdAt, 40) || new Date().toISOString();
  const updatedAt = boundedText(input.updatedAt, 40) || createdAt;
  return {
    id,
    title: boundedText(input.title, MAX_TITLE) || "NEXUS Research",
    query: boundedText(input.query, MAX_QUERY),
    status: ["completed", "in_progress", "failed", "review_required"].includes(input.status) ? input.status : "completed",
    summary: boundedText(input.summary, MAX_SUMMARY),
    registry,
    audit,
    sources,
    claims,
    createdAt,
    updatedAt
  };
}

/**
 * Persist a bounded research result to D1.
 * Source text is stored as untrusted evidence data; this layer never executes it.
 * Re-saving the same run id replaces its source and claim snapshot atomically via D1 batch.
 */
export async function saveResearchRun(db, input) {
  requireDb(db);
  const run = normalizeRun(input);
  const statements = [
    db.prepare(`INSERT INTO research_runs
      (id, title, query, status, summary, registry_json, audit_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, query=excluded.query,
      status=excluded.status, summary=excluded.summary, registry_json=excluded.registry_json,
      audit_json=excluded.audit_json, updated_at=excluded.updated_at`)
      .bind(run.id, run.title, run.query, run.status, run.summary,
        safeJson(run.registry), safeJson(run.audit), run.createdAt, run.updatedAt),
    db.prepare("DELETE FROM research_sources WHERE run_id = ?").bind(run.id),
    db.prepare("DELETE FROM research_claims WHERE run_id = ?").bind(run.id)
  ];

  for (const source of run.sources) {
    const url = boundedText(source.url, 2048);
    if (!/^https?:\/\//i.test(url)) continue;
    statements.push(db.prepare(`INSERT INTO research_sources
      (id, run_id, url, domain, title, source_type, fetched_at, published_at, freshness, content, content_truncated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(
        boundedText(source.id, 100) || crypto.randomUUID(),
        run.id,
        url,
        boundedText(source.domain, 255),
        boundedText(source.title, 300),
        boundedText(source.sourceType, 40) || "unknown",
        boundedText(source.fetchedAt, 40) || null,
        boundedText(source.publishedAt, 40) || null,
        boundedText(source.freshness, 40) || "unknown",
        boundedText(source.content, 12000),
        source.contentTruncated ? 1 : 0
      ));
  }

  for (const claim of run.claims) {
    statements.push(db.prepare(`INSERT INTO research_claims
      (id, run_id, text, status, evidence_json)
      VALUES (?, ?, ?, ?, ?)`)
      .bind(
        boundedText(claim.id, 100) || crypto.randomUUID(),
        run.id,
        boundedText(claim.text, 1000),
        boundedText(claim.status, 60) || "needs_review",
        safeJson(Array.isArray(claim.evidence) ? claim.evidence.slice(0, 20) : [], 16000)
      ));
  }

  await db.batch(statements);
  return { id: run.id, status: run.status, sourceCount: run.sources.length, claimCount: run.claims.length, updatedAt: run.updatedAt };
}

export async function getResearchRun(db, id) {
  requireDb(db);
  const runId = boundedText(id, 100);
  if (!runId) return null;
  const row = await db.prepare("SELECT * FROM research_runs WHERE id = ?").bind(runId).first();
  if (!row) return null;
  const [sourceResult, claimResult] = await Promise.all([
    db.prepare("SELECT id, url, domain, title, source_type AS sourceType, fetched_at AS fetchedAt, published_at AS publishedAt, freshness, content, content_truncated AS contentTruncated FROM research_sources WHERE run_id = ? ORDER BY rowid ASC").bind(runId).all(),
    db.prepare("SELECT id, text, status, evidence_json AS evidenceJson FROM research_claims WHERE run_id = ? ORDER BY rowid ASC").bind(runId).all()
  ]);
  return {
    id: row.id, title: row.title, query: row.query, status: row.status, summary: row.summary,
    registry: JSON.parse(row.registry_json || "{}"),
    audit: JSON.parse(row.audit_json || "{}"),
    sources: (sourceResult.results || []).map(source => ({ ...source, contentTruncated: Boolean(source.contentTruncated) })),
    claims: (claimResult.results || []).map(claim => ({
      id: claim.id, text: claim.text, status: claim.status, evidence: JSON.parse(claim.evidenceJson || "[]")
    })),
    createdAt: row.created_at, updatedAt: row.updated_at
  };
}

export async function listResearchRuns(db, options = {}) {
  requireDb(db);
  const limit = Math.max(1, Math.min(MAX_RUNS_PAGE, Number(options.limit) || 20));
  const before = boundedText(options.before, 40);
  const statement = before
    ? db.prepare("SELECT id, title, query, status, summary, created_at AS createdAt, updated_at AS updatedAt FROM research_runs WHERE created_at < ? ORDER BY created_at DESC LIMIT ?").bind(before, limit)
    : db.prepare("SELECT id, title, query, status, summary, created_at AS createdAt, updated_at AS updatedAt FROM research_runs ORDER BY created_at DESC LIMIT ?").bind(limit);
  const result = await statement.all();
  return result.results || [];
}
