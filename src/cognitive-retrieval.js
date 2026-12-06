const STOP_WORDS = new Set(["aber","alle","als","also","am","an","auch","auf","aus","bei","bin","bis","das","dass","dem","den","der","des","die","dies","doch","du","ein","eine","einer","eines","er","es","für","hat","ich","im","in","ist","mit","nicht","oder","sie","sind","so","und","von","war","was","wie","wir","zu","zum","zur"]);
function tokens(value) {
  return [...new Set(String(value || "").toLocaleLowerCase("de").normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]{3,}/g) || [])]
    .filter(token => !STOP_WORDS.has(token));
}
function scoreText(queryTokens, content) {
  const haystack = String(content || "").toLocaleLowerCase("de");
  const contentTokens = new Set(tokens(haystack));
  let score = 0;
  for (const token of queryTokens) if (contentTokens.has(token)) score += Math.min(3, token.length / 4);
  const normalizedQuery = queryTokens.join(" ");
  if (normalizedQuery.length > 8 && haystack.includes(normalizedQuery)) score += 2;
  return score;
}
function clip(value, max) { return String(value || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max); }

/**
 * Retrieves only user-approved memory facts and explicitly recorded observations.
 * Model-authored hypotheses and experiment conclusions are intentionally excluded
 * from factual context until independently reviewed.
 */
export async function retrieveCognitiveContext(db, query, options = {}) {
  if (!db) throw new Error("D1-Datenbank ist nicht verfügbar.");
  const limit = Math.max(1, Math.min(12, Number(options.limit) || 8));
  const [factsResult, eventsResult] = await Promise.all([
    db.prepare("SELECT id, fact, category, updated_at FROM memory_facts ORDER BY updated_at DESC LIMIT 200").all(),
    db.prepare("SELECT id, payload_json, created_at FROM cognitive_events WHERE kind = 'observation.recorded' ORDER BY created_at DESC LIMIT 200").all()
  ]);
  const queryTokens = tokens(query);
  if (!queryTokens.length) return { items: [], context: "" };
  const candidates = [];
  for (const row of factsResult.results || []) {
    const content = clip(row.fact, 1000);
    const score = scoreText(queryTokens, content);
    if (score > 0) candidates.push({ score, date: row.updated_at, type: "user-approved memory", source: "user", confidence: 1, content, category: clip(row.category, 40) });
  }
  for (const row of eventsResult.results || []) {
    let payload;
    try { payload = JSON.parse(row.payload_json || "{}"); } catch { continue; }
    if (payload.source !== "user") continue;
    const content = clip(payload.content, 1000);
    const score = scoreText(queryTokens, content);
    if (score > 0) candidates.push({ score, date: row.created_at, type: "recorded user observation", source: "user", confidence: Math.max(0, Math.min(1, Number(payload.confidence) || 0)), content, category: (payload.tags || []).slice(0, 4).join(", ") });
  }
  candidates.sort((a,b) => b.score-a.score || String(b.date).localeCompare(String(a.date)));
  const items = candidates.slice(0, limit).map(({score, ...item}) => item);
  const context = items.map((item, index) =>
    (index + 1) + ". [" + item.type + "; source=" + item.source + "; confidence=" + item.confidence.toFixed(2) + "; date=" + item.date + "] " + item.content
  ).join("\n").slice(0, 5000);
  return { items, context };
}
