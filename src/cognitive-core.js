const MAX_TEXT = 4000;
const MAX_EVIDENCE = 12;
const SOURCES = new Set(["user", "model", "tool", "research", "simulation"]);
const EXPERIMENT_MODES = new Set(["thought_experiment", "offline_analysis", "local_simulation"]);
const IMPROVEMENT_AREAS = new Set(["prompt", "orchestration", "memory", "evaluation"]);

function boundedText(value, label, max = MAX_TEXT) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(label + " fehlt.");
  return text.slice(0, max);
}
function confidenceValue(value, fallback = 0.5) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1) throw new Error("Konfidenz muss zwischen 0 und 1 liegen.");
  return number;
}
function parseJson(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}
function stamp() { return new Date().toISOString(); }
function id() { return crypto.randomUUID(); }

export function createInitialSelfModel() {
  return {
    version: 1, system: "NEXUS",
    description: "Ein modulares KI-System zur Problemlösung, Forschung und Untersuchung kognitiver Architekturen.",
    capabilities: ["reasoning", "planning", "multi-agent coordination", "memory retrieval", "hypothesis tracking", "experiment logging"],
    knownLimits: [
      "Modell-Ausgaben können falsch oder unvollständig sein.",
      "Ein Selbstmodell ist eine funktionale Repräsentation und kein Nachweis subjektiven Erlebens.",
      "Modellgewichte verändern sich nicht automatisch durch das Speichern von Erinnerungen.",
      "Externe Aktionen und Änderungen am eigenen Code benötigen explizite Berechtigungen."
    ],
    consciousnessAssessment: "not_established", updatedAt: stamp()
  };
}
export function normalizeObservation(input = {}) {
  const source = String(input.source || "user").trim();
  if (!SOURCES.has(source)) throw new Error("Unbekannte Beobachtungsquelle.");
  return {
    id: id(), content: boundedText(input.content, "Beobachtung"), source,
    confidence: confidenceValue(input.confidence),
    tags: Array.isArray(input.tags) ? input.tags.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 8) : [],
    createdAt: stamp()
  };
}
export function normalizeHypothesis(input = {}) {
  return {
    id: id(), question: boundedText(input.question, "Forschungsfrage", 500),
    hypothesis: boundedText(input.hypothesis, "Hypothese", 1600),
    confidence: confidenceValue(input.confidence), status: "open", evidence: [],
    createdAt: stamp(), updatedAt: stamp()
  };
}
export function normalizeExperiment(input = {}) {
  const mode = String(input.mode || "offline_analysis");
  if (!EXPERIMENT_MODES.has(mode)) throw new Error("Experimentmodus nicht erlaubt. Zulässig sind Gedankenexperiment, Offline-Analyse und lokale Simulation.");
  return {
    id: id(), hypothesisId: boundedText(input.hypothesisId, "Hypothesen-ID", 80),
    title: boundedText(input.title, "Experimenttitel", 180), mode,
    design: boundedText(input.design, "Versuchsdesign", 3000),
    status: "proposed", result: null, createdAt: stamp(), updatedAt: stamp()
  };
}
export function normalizeImprovementProposal(input = {}) {
  const area = String(input.area || "evaluation");
  if (!IMPROVEMENT_AREAS.has(area)) throw new Error("Unbekannter Verbesserungsbereich.");
  return {
    id: id(), title: boundedText(input.title, "Titel", 180), area,
    rationale: boundedText(input.rationale, "Begründung", 1800),
    proposedChange: boundedText(input.proposedChange, "Verbesserungsvorschlag", 3000),
    status: "proposed", createdAt: stamp(), updatedAt: stamp()
  };
}
async function appendEvent(db, kind, payload) {
  await db.prepare("INSERT INTO cognitive_events (id, kind, payload_json, created_at) VALUES (?, ?, ?, ?)")
    .bind(id(), kind, JSON.stringify(payload), stamp()).run();
}
async function ensureState(db) {
  const now = stamp(), selfModel = createInitialSelfModel();
  await db.prepare("INSERT OR IGNORE INTO cognitive_state (id, revision, self_model_json, world_model_json, attention_json, updated_at) VALUES ('primary', 1, ?, ?, ?, ?)")
    .bind(JSON.stringify(selfModel), JSON.stringify({ version: 1, observationCount: 0, lastObservationAt: null, claims: [] }),
      JSON.stringify({ currentFocus: null, activeHypothesisIds: [], updatedAt: now }), now).run();
  return db.prepare("SELECT * FROM cognitive_state WHERE id = 'primary'").first();
}
export async function loadCognitiveSnapshot(db) {
  if (!db) throw new Error("D1-Datenbank ist nicht verfügbar.");
  const state = await ensureState(db);
  const [events, hypotheses, experiments, proposals, counts] = await Promise.all([
    db.prepare("SELECT id, kind, payload_json, created_at FROM cognitive_events ORDER BY created_at DESC LIMIT 20").all(),
    db.prepare("SELECT id, question, hypothesis, confidence, status, evidence_json, created_at, updated_at FROM cognitive_hypotheses ORDER BY updated_at DESC LIMIT 20").all(),
    db.prepare("SELECT id, hypothesis_id, title, mode, design, status, result_json, created_at, updated_at FROM cognitive_experiments ORDER BY updated_at DESC LIMIT 20").all(),
    db.prepare("SELECT id, title, area, rationale, proposed_change, status, created_at, updated_at FROM cognitive_improvement_proposals ORDER BY updated_at DESC LIMIT 20").all(),
    db.prepare("SELECT (SELECT COUNT(*) FROM cognitive_events) AS events, (SELECT COUNT(*) FROM cognitive_hypotheses) AS hypotheses, (SELECT COUNT(*) FROM cognitive_experiments) AS experiments, (SELECT COUNT(*) FROM cognitive_improvement_proposals) AS proposals").first()
  ]);
  return {
    revision: state.revision, selfModel: parseJson(state.self_model_json, createInitialSelfModel()),
    worldModel: parseJson(state.world_model_json, { version: 1, observationCount: 0, claims: [] }),
    attention: parseJson(state.attention_json, { currentFocus: null, activeHypothesisIds: [] }),
    counts: counts || { events: 0, hypotheses: 0, experiments: 0, proposals: 0 },
    events: (events.results || []).map(row => ({ ...row, payload: parseJson(row.payload_json, {}) })),
    hypotheses: (hypotheses.results || []).map(row => ({ ...row, evidence: parseJson(row.evidence_json, []) })),
    experiments: (experiments.results || []).map(row => ({ ...row, result: parseJson(row.result_json, null) })),
    improvementProposals: proposals.results || []
  };
}
export async function recordObservation(db, input) {
  const observation = normalizeObservation(input);
  const state = await ensureState(db);
  const world = parseJson(state.world_model_json, { version: 1, observationCount: 0, claims: [] });
  world.observationCount = Number(world.observationCount || 0) + 1;
  world.lastObservationAt = observation.createdAt;
  await db.prepare("UPDATE cognitive_state SET revision = revision + 1, world_model_json = ?, updated_at = ? WHERE id = 'primary'")
    .bind(JSON.stringify(world), observation.createdAt).run();
  await appendEvent(db, "observation.recorded", observation);
  return observation;
}
export async function createHypothesis(db, input) {
  const item = normalizeHypothesis(input);
  await db.prepare("INSERT INTO cognitive_hypotheses (id, question, hypothesis, confidence, status, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', '[]', ?, ?)")
    .bind(item.id, item.question, item.hypothesis, item.confidence, item.createdAt, item.updatedAt).run();
  await appendEvent(db, "hypothesis.created", item);
  return item;
}
export async function createExperiment(db, input) {
  const item = normalizeExperiment(input);
  const hypothesis = await db.prepare("SELECT id FROM cognitive_hypotheses WHERE id = ?").bind(item.hypothesisId).first();
  if (!hypothesis) throw new Error("Die zugehörige Hypothese wurde nicht gefunden.");
  await db.prepare("INSERT INTO cognitive_experiments (id, hypothesis_id, title, mode, design, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?)")
    .bind(item.id, item.hypothesisId, item.title, item.mode, item.design, item.createdAt, item.updatedAt).run();
  await appendEvent(db, "experiment.proposed", item);
  return item;
}
export async function recordExperimentResult(db, experimentId, input = {}) {
  const row = await db.prepare("SELECT * FROM cognitive_experiments WHERE id = ?").bind(String(experimentId)).first();
  if (!row) throw new Error("Experiment nicht gefunden.");
  if (!["proposed", "running"].includes(row.status)) throw new Error("Für dieses Experiment kann kein Ergebnis mehr eingetragen werden.");
  const outcome = String(input.outcome || "inconclusive");
  if (!["supports", "contradicts", "inconclusive"].includes(outcome)) throw new Error("Ungültiges Ergebnis.");
  const result = {
    outcome, summary: boundedText(input.summary, "Ergebnis", 2000),
    evidence: Array.isArray(input.evidence) ? input.evidence.map(x => String(x).trim().slice(0, 500)).filter(Boolean).slice(0, MAX_EVIDENCE) : [],
    recordedAt: stamp(), recordedBy: "authenticated_user"
  };
  await db.prepare("UPDATE cognitive_experiments SET status = 'completed', result_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(result), result.recordedAt, row.id).run();
  const hypothesis = await db.prepare("SELECT evidence_json FROM cognitive_hypotheses WHERE id = ?").bind(row.hypothesis_id).first();
  const evidence = parseJson(hypothesis?.evidence_json, []);
  evidence.push({ experimentId: row.id, ...result });
  await db.prepare("UPDATE cognitive_hypotheses SET evidence_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(evidence.slice(-MAX_EVIDENCE)), result.recordedAt, row.hypothesis_id).run();
  await appendEvent(db, "experiment.completed", { experimentId: row.id, hypothesisId: row.hypothesis_id, ...result });
  return { id: row.id, status: "completed", result };
}
export async function proposeImprovement(db, input) {
  const item = normalizeImprovementProposal(input);
  await db.prepare("INSERT INTO cognitive_improvement_proposals (id, title, area, rationale, proposed_change, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?)")
    .bind(item.id, item.title, item.area, item.rationale, item.proposedChange, item.createdAt, item.updatedAt).run();
  await appendEvent(db, "improvement.proposed", item);
  return item;
}
export async function reviewImprovement(db, proposalId, approved) {
  if (typeof approved !== "boolean") throw new Error("Eine explizite Freigabeentscheidung ist erforderlich.");
  const status = approved ? "approved_for_human_implementation" : "rejected";
  const now = stamp();
  const result = await db.prepare("UPDATE cognitive_improvement_proposals SET status = ?, updated_at = ? WHERE id = ? AND status = 'proposed'")
    .bind(status, now, String(proposalId)).run();
  if (!result.meta?.changes) throw new Error("Vorschlag nicht gefunden oder bereits geprüft.");
  await appendEvent(db, "improvement.reviewed", { proposalId: String(proposalId), status });
  return { id: String(proposalId), status };
}


export function normalizeResearchEvidence(run) {
  if (!run || typeof run !== "object" || !String(run.id || "").trim()) throw new Error("Research-Lauf fehlt.");
  const claims = Array.isArray(run.claims) ? run.claims : Array.isArray(run.audit?.claims) ? run.audit.claims : [];
  return claims.slice(0, MAX_EVIDENCE).map(claim => ({
    researchRunId: String(run.id).slice(0, 100),
    claimId: String(claim.id || "").slice(0, 100),
    claim: boundedText(claim.text || "Unbenannte Aussage", "Research-Aussage", 500),
    auditStatus: String(claim.status || "needs_review").slice(0, 60),
    evidence: Array.isArray(claim.evidence) ? claim.evidence.slice(0, 4).map(item => ({
      sourceId: String(item.sourceId || item.source_id || "").slice(0, 100),
      relation: ["supports", "contradicts"].includes(item.relation) ? item.relation : "unclassified",
      quote: String(item.quote || "").slice(0, 300)
    })) : []
  }));
}
export async function attachResearchToHypothesis(db, hypothesisId, run) {
  const idValue = boundedText(hypothesisId, 80);
  const row = await db.prepare("SELECT evidence_json, status FROM cognitive_hypotheses WHERE id = ?").bind(idValue).first();
  if (!row) throw new Error("Hypothese nicht gefunden.");
  const additions = normalizeResearchEvidence(run);
  if (!additions.length) throw new Error("Der Research-Lauf enthält keine prüfbaren Aussagen.");
  const current = parseJson(row.evidence_json, []);
  const known = new Set(current.map(item => item.researchRunId + ":" + item.claimId));
  const fresh = additions.filter(item => !known.has(item.researchRunId + ":" + item.claimId));
  if (!fresh.length) throw new Error("Diese Research-Belege sind bereits mit der Hypothese verknüpft.");
  const now = stamp();
  const evidence = [...current, ...fresh].slice(-MAX_EVIDENCE);
  await db.prepare("UPDATE cognitive_hypotheses SET evidence_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(evidence), now, idValue).run();
  await appendEvent(db, "hypothesis.research_attached", {
    hypothesisId: idValue, researchRunId: String(run.id).slice(0, 100),
    attachedClaims: fresh.length, researchStatus: String(run.status || "unknown"),
    note: "Research-Belege sind angehängt; der Hypothesenstatus bleibt unverändert und benötigt eine unabhängige Bewertung."
  });
  return { hypothesisId: idValue, researchRunId: String(run.id), attachedClaims: fresh.length, statusUnchanged: true };
}
