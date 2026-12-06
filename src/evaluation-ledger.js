const MAX_NOTE = 1200;
const MAX_LIMIT = 50;
const DECISIONS = new Set(["accept", "reject", "defer"]);
const clean = (value, max) => String(value ?? "").trim().slice(0, max);

export async function recordEvaluationReview(db, input = {}) {
  if (!db) throw new Error("D1-Datenbank ist nicht verfügbar.");
  const hypothesisId = clean(input.hypothesisId, 100);
  const decision = clean(input.decision, 30);
  const note = clean(input.note, MAX_NOTE);
  if (!hypothesisId) throw new Error("Hypothesen-ID fehlt.");
  if (!DECISIONS.has(decision)) throw new Error("Entscheidung muss accept, reject oder defer sein.");
  if (!input.evaluation || input.evaluation.hypothesisId !== hypothesisId) throw new Error("Passende Evaluation fehlt.");

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const record = {
    id, hypothesisId, decision,
    recommendation: clean(input.evaluation.recommendation, 40) || "unknown",
    rationale: clean(input.evaluation.rationale, 1000),
    note, evaluation: input.evaluation,
    reviewer: "authenticated_user", createdAt
  };
  await db.prepare(
    "INSERT INTO cognitive_evaluation_reviews (id, hypothesis_id, decision, recommendation, rationale, note, evaluation_json, reviewer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    id, hypothesisId, decision, record.recommendation, record.rationale,
    note, JSON.stringify(input.evaluation), record.reviewer, createdAt
  ).run();
  return record;
}

export async function listEvaluationReviews(db, options = {}) {
  if (!db) throw new Error("D1-Datenbank ist nicht verfügbar.");
  const requested = Number(options.limit) || 20;
  const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(requested)));
  const result = await db.prepare(
    "SELECT id, hypothesis_id, decision, recommendation, rationale, note, evaluation_json, reviewer, created_at FROM cognitive_evaluation_reviews ORDER BY created_at DESC LIMIT ?"
  ).bind(limit).all();
  return (result.results || []).map(row => {
    let evaluation = {};
    try { evaluation = JSON.parse(row.evaluation_json || "{}"); } catch {}
    return {
      id: row.id, hypothesisId: row.hypothesis_id, decision: row.decision,
      recommendation: row.recommendation, rationale: row.rationale,
      note: row.note, evaluation, reviewer: row.reviewer, createdAt: row.created_at
    };
  });
}
