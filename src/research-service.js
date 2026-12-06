import { searchFirecrawl } from "./firecrawl-adapter.js";
import { buildSourceRegistry, auditResearchClaims } from "./research-engine.js";
import { persistResearchSnapshot, loadResearchSnapshot } from "./research-store.js";

/**
 * Executes one bounded provider search, builds the evidence registry and persists
 * it before returning. Claims are only audited when explicitly supplied by a
 * trusted upstream extractor; no model-generated facts are fabricated here.
 */
export async function runFirecrawlResearch(env, input = {}, fetchImpl = globalThis.fetch) {
  const query = String(input.query ?? "").trim().slice(0, 500);
  if (!query) throw new TypeError("Research query is required.");
  if (!env?.DB) throw new Error("D1 database binding is unavailable.");
  const sessionId = String(input.sessionId || crypto.randomUUID());
  const now = input.now || new Date().toISOString();
  const limit = Math.max(1, Math.min(5, Math.floor(Number(input.limit) || 5)));
  const result = await searchFirecrawl(env, query, { limit }, fetchImpl);
  const registry = buildSourceRegistry(result.sources, {
    now,
    maxSources: limit,
    maxContentChars: 12000,
    maxTotalChars: 60000
  });
  const audit = auditResearchClaims(Array.isArray(input.claims) ? input.claims : [], registry);
  const saved = await persistResearchSnapshot(env.DB, {
    sessionId, query, registry, audit, now
  });
  return {
    ok: true,
    session: { id: sessionId, query, savedAt: saved.savedAt },
    provider: result.provider,
    creditsUsed: result.creditsUsed,
    registry,
    audit
  };
}

export async function getResearchSession(env, sessionId) {
  if (!env?.DB) throw new Error("D1 database binding is unavailable.");
  return loadResearchSnapshot(env.DB, sessionId);
}
