const MAX_LABEL = 180;
const MAX_DESCRIPTION = 1200;
const MAX_EVIDENCE = 20;

function clean(value, max) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function dbRequired(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1 binding is required.");
}
function canonical(value) {
  return clean(value, MAX_LABEL).normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ");
}
function parseJson(value, fallback) {
  try { return JSON.parse(value || ""); } catch { return fallback; }
}

export async function createKnowledgeEntity(db, input = {}) {
  dbRequired(db);
  const entityType = clean(input.entityType, 48).toLocaleLowerCase();
  const label = clean(input.label, MAX_LABEL);
  const canonicalKey = canonical(input.canonicalKey || label);
  if (!/^[a-z][a-z0-9_-]{1,47}$/.test(entityType)) throw new TypeError("Invalid entity type.");
  if (label.length < 2 || !canonicalKey) throw new TypeError("Entity label must contain at least two characters.");
  const now = new Date().toISOString();
  const existing = await db.prepare("SELECT id, entity_type AS entityType, canonical_key AS canonicalKey, label, description, created_at AS createdAt, updated_at AS updatedAt FROM knowledge_entities WHERE entity_type = ? AND canonical_key = ?")
    .bind(entityType, canonicalKey).first();
  if (existing) return existing;
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO knowledge_entities (id, entity_type, canonical_key, label, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, entityType, canonicalKey, label, clean(input.description, MAX_DESCRIPTION), now, now).run();
  return { id, entityType, canonicalKey, label, description: clean(input.description, MAX_DESCRIPTION), createdAt: now, updatedAt: now };
}

export async function createKnowledgeRelation(db, input = {}) {
  dbRequired(db);
  const fromId = clean(input.fromEntityId, 100), toId = clean(input.toEntityId, 100);
  const predicate = clean(input.predicate, 80).toLocaleLowerCase().replace(/\s+/g, "_");
  if (!fromId || !toId || fromId === toId) throw new TypeError("Two different entity IDs are required.");
  if (!/^[a-z][a-z0-9_]{1,79}$/.test(predicate)) throw new TypeError("Invalid relation predicate.");
  const [from, to] = await Promise.all([
    db.prepare("SELECT id FROM knowledge_entities WHERE id = ?").bind(fromId).first(),
    db.prepare("SELECT id FROM knowledge_entities WHERE id = ?").bind(toId).first()
  ]);
  if (!from || !to) throw new Error("Both knowledge entities must exist.");
  const confidence = Math.max(0, Math.min(1, Number(input.confidence ?? 0.5)));
  const evidence = (Array.isArray(input.evidence) ? input.evidence : []).slice(0, MAX_EVIDENCE).map(item => ({
    sourceId: clean(item?.sourceId, 100),
    url: clean(item?.url, 2048),
    quote: clean(item?.quote, 500)
  })).filter(item => item.sourceId || item.url || item.quote);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO knowledge_relations
    (id, from_entity_id, predicate, to_entity_id, confidence, status, evidence_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?, ?)
    ON CONFLICT(from_entity_id, predicate, to_entity_id) DO UPDATE SET
    confidence=excluded.confidence, evidence_json=excluded.evidence_json, updated_at=excluded.updated_at`)
    .bind(id, fromId, predicate, toId, confidence, JSON.stringify(evidence), now, now).run();
  return db.prepare("SELECT id, from_entity_id AS fromEntityId, predicate, to_entity_id AS toEntityId, confidence, status, evidence_json AS evidenceJson, created_at AS createdAt, updated_at AS updatedAt FROM knowledge_relations WHERE from_entity_id = ? AND predicate = ? AND to_entity_id = ?")
    .bind(fromId, predicate, toId).first().then(row => ({ ...row, evidence: parseJson(row?.evidenceJson, []) }));
}

export async function reviewKnowledgeRelation(db, id, status) {
  dbRequired(db);
  if (!["accepted", "rejected"].includes(status)) throw new TypeError("Review status must be accepted or rejected.");
  const now = new Date().toISOString();
  const result = await db.prepare("UPDATE knowledge_relations SET status = ?, updated_at = ? WHERE id = ? AND status IN ('proposed', 'accepted', 'rejected')")
    .bind(status, now, clean(id, 100)).run();
  if (!result.meta?.changes) return null;
  return db.prepare("SELECT id, from_entity_id AS fromEntityId, predicate, to_entity_id AS toEntityId, confidence, status, evidence_json AS evidenceJson, updated_at AS updatedAt FROM knowledge_relations WHERE id = ?")
    .bind(clean(id, 100)).first().then(row => ({ ...row, evidence: parseJson(row?.evidenceJson, []) }));
}

export async function listKnowledgeEntities(db, limit = 50) {
  dbRequired(db);
  const bounded = Math.max(1, Math.min(100, Number(limit) || 50));
  const result = await db.prepare("SELECT id, entity_type AS entityType, canonical_key AS canonicalKey, label, description, created_at AS createdAt, updated_at AS updatedAt FROM knowledge_entities ORDER BY updated_at DESC LIMIT ?")
    .bind(bounded).all();
  return result.results || [];
}

export async function getKnowledgeGraph(db, entityId, limit = 100) {
  dbRequired(db);
  const bounded = Math.max(1, Math.min(200, Number(limit) || 100));
  const id = clean(entityId, 100);
  const sql = `SELECT r.id, r.from_entity_id AS fromEntityId, r.predicate, r.to_entity_id AS toEntityId,
    r.confidence, r.status, r.evidence_json AS evidenceJson,
    f.label AS fromLabel, f.entity_type AS fromType,
    t.label AS toLabel, t.entity_type AS toType
    FROM knowledge_relations r
    JOIN knowledge_entities f ON f.id = r.from_entity_id
    JOIN knowledge_entities t ON t.id = r.to_entity_id
    WHERE r.status = 'accepted' ${id ? "AND (r.from_entity_id = ? OR r.to_entity_id = ?)" : ""}
    ORDER BY r.updated_at DESC LIMIT ?`;
  const statement = id ? db.prepare(sql).bind(id, id, bounded) : db.prepare(sql).bind(bounded);
  const result = await statement.all();
  const edges = (result.results || []).map(row => ({ ...row, evidence: parseJson(row.evidenceJson, []) }));
  const nodesById = new Map();
  for (const edge of edges) {
    nodesById.set(edge.fromEntityId, { id: edge.fromEntityId, label: edge.fromLabel, type: edge.fromType });
    nodesById.set(edge.toEntityId, { id: edge.toEntityId, label: edge.toLabel, type: edge.toType });
  }
  return { nodes: [...nodesById.values()], edges, nodeCount: nodesById.size, edgeCount: edges.length };
}
