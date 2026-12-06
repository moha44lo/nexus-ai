function requireDb(db, needsBatch = true) {
  if (!db || typeof db.prepare !== "function" || (needsBatch && typeof db.batch !== "function")) {
    throw new TypeError("A Cloudflare D1 binding with prepare() and batch() is required.");
  }
}
function safeId(value, label) {
  const id = String(value ?? "").trim();
  if (!id || id.length > 160) throw new TypeError(label + " must be a non-empty string of at most 160 characters.");
  return id;
}
function safeText(value, max = 12000) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function rows(result) {
  return Array.isArray(result?.results) ? result.results : [];
}

/**
 * Persists a complete, already bounded research snapshot in one D1 batch.
 * IDs are namespaced by session to avoid collisions between independently
 * generated source/claim IDs. All page text remains untrusted evidence data.
 */
export async function persistResearchSnapshot(db, input = {}) {
  requireDb(db);
  const sessionId = safeId(input.sessionId, "sessionId");
  const query = safeText(input.query, 2000);
  const registry = input.registry || { sources: [] };
  const audit = input.audit || { claims: [] };
  const sources = Array.isArray(registry.sources) ? registry.sources.slice(0, 30) : [];
  const claims = Array.isArray(audit.claims) ? audit.claims.slice(0, 20) : [];
  const now = new Date(input.now || Date.now()).toISOString();
  const synthesis = input.synthesis || {};
  const synthesisStatus = ["completed", "failed", "unavailable"].includes(synthesis.status) ? synthesis.status : "unavailable";
  const summary = safeText(synthesis.summary, 5000);
  const statements = [
    db.prepare(`INSERT INTO research_sessions (id, query, status, source_count, claim_count, synthesis_status, summary, created_at, updated_at)
      VALUES (?, ?, 'saved', ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET query=excluded.query, status='saved',
      source_count=excluded.source_count, claim_count=excluded.claim_count,
      synthesis_status=excluded.synthesis_status, summary=excluded.summary, updated_at=excluded.updated_at`)
      .bind(sessionId, query, sources.length, claims.length, synthesisStatus, summary, now, now)
  ];
  const sourceIds = new Map();
  for (const source of sources) {
    const originalId = safeId(source.id, "source.id");
    const id = sessionId + ":src:" + originalId;
    sourceIds.set(originalId, id);
    statements.push(db.prepare(`INSERT INTO research_sources
      (id, session_id, original_id, canonical_url, title, domain, source_type, fetched_at, published_at, freshness, content, content_truncated, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, domain=excluded.domain,
      source_type=excluded.source_type, fetched_at=excluded.fetched_at,
      published_at=excluded.published_at, freshness=excluded.freshness,
      content=excluded.content, content_truncated=excluded.content_truncated`)
      .bind(id, sessionId, originalId, safeText(source.url, 2048), safeText(source.title, 300),
        safeText(source.domain, 255), safeText(source.sourceType, 40) || "unknown",
        source.fetchedAt || null, source.publishedAt || null, safeText(source.freshness, 40) || "unknown",
        safeText(source.content, 12000), source.contentTruncated ? 1 : 0, now));
  }
  for (const claim of claims) {
    const originalId = safeId(claim.id, "claim.id");
    const claimId = sessionId + ":claim:" + originalId;
    statements.push(db.prepare(`INSERT INTO research_claims (id, session_id, original_id, claim_text, audit_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET claim_text=excluded.claim_text, audit_status=excluded.audit_status`)
      .bind(claimId, sessionId, originalId, safeText(claim.text, 1000), safeText(claim.status, 60) || "unsupported", now));
    for (let index = 0; index < (Array.isArray(claim.evidence) ? claim.evidence.length : 0) && index < 2; index++) {
      const evidence = claim.evidence[index];
      const sourceId = sourceIds.get(String(evidence.sourceId));
      if (!sourceId) continue;
      const evidenceId = claimId + ":e:" + index;
      statements.push(db.prepare(`INSERT INTO research_claim_evidence (id, claim_id, source_id, relation, quote, verification_status)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET relation=excluded.relation, quote=excluded.quote,
        verification_status=excluded.verification_status`)
        .bind(evidenceId, claimId, sourceId,
          evidence.relation === "contradicts" ? "contradicts" : "supports",
          safeText(evidence.quote, 500), safeText(evidence.status, 60) || "needs_review"));
    }
  }
  await db.batch(statements);
  return { sessionId, savedSources: sources.length, savedClaims: claims.length, savedAt: now };
}

export async function loadResearchSnapshot(db, sessionId) {
  requireDb(db, false);
  const id = safeId(sessionId, "sessionId");
  const session = await db.prepare("SELECT id, query, status, source_count, claim_count, synthesis_status, summary, created_at, updated_at FROM research_sessions WHERE id = ?")
    .bind(id).first();
  if (!session) return null;
  const [sourceResult, claimResult] = await Promise.all([
    db.prepare("SELECT id, original_id, canonical_url, title, domain, source_type, fetched_at, published_at, freshness, content, content_truncated FROM research_sources WHERE session_id = ? ORDER BY created_at, id")
      .bind(id).all(),
    db.prepare("SELECT id, original_id, claim_text, audit_status FROM research_claims WHERE session_id = ? ORDER BY created_at, id")
      .bind(id).all()
  ]);
  const sourceRows = rows(sourceResult);
  const claimRows = rows(claimResult);
  const evidenceResult = await db.prepare(`SELECT e.id, e.claim_id, e.source_id, e.relation, e.quote, e.verification_status
    FROM research_claim_evidence e
    INNER JOIN research_claims c ON c.id = e.claim_id
    WHERE c.session_id = ? ORDER BY e.id`).bind(id).all();
  const evidenceRows = rows(evidenceResult);
  const sources = sourceRows.map(row => ({
    id: row.original_id, url: row.canonical_url, title: row.title, domain: row.domain,
    sourceType: row.source_type, fetchedAt: row.fetched_at, publishedAt: row.published_at,
    freshness: row.freshness, content: row.content, contentTruncated: Boolean(row.content_truncated),
    trust: "unrated", contentHandling: "untrusted_source_data"
  }));
  const sourceByDbId = new Map(sourceRows.map(row => [row.id, row.original_id]));
  const claims = claimRows.map(row => ({
    id: row.original_id, text: row.claim_text, status: row.audit_status,
    evidence: evidenceRows.filter(e => e.claim_id === row.id).map(e => ({
      sourceId: sourceByDbId.get(e.source_id) || null, relation: e.relation,
      quote: e.quote, status: e.verification_status
    }))
  }));
  return {
    session: { id: session.id, query: session.query, status: session.status, createdAt: session.created_at, updatedAt: session.updated_at },
    registry: { version: "1.0", sourceCount: sources.length, sources },
    audit: { version: "1.0", claimCount: claims.length, sourceCount: sources.length, claims },
    synthesis: { status: session.synthesis_status || "unavailable", summary: session.summary || "" }
  };
}
