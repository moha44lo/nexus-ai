import test from "node:test";
import assert from "node:assert/strict";
import { persistResearchSnapshot, loadResearchSnapshot } from "../src/research-store.js";

function mockD1() {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return { id: "session-1", query: "test", synthesis_status: "completed", summary: "Persisted synthesis", status: "saved", created_at: "2026-12-06", updated_at: "2026-12-06" }; },
        async all() {
          if (sql.includes("FROM research_sources WHERE")) return { results: [{ id:"session-1:src:s1", original_id:"s1", canonical_url:"https://example.com", title:"Example", domain:"example.com", source_type:"primary", fetched_at:null, published_at:null, freshness:"unknown", content:"Source evidence paragraph.", content_truncated:0 }] };
          if (sql.includes("FROM research_claims WHERE")) return { results: [{ id:"session-1:claim:c1", original_id:"c1", claim_text:"A claim", audit_status:"supported_but_review_freshness" }] };
          if (sql.includes("FROM research_claim_evidence")) return { results: [{ id:"e1", claim_id:"session-1:claim:c1", source_id:"session-1:src:s1", relation:"supports", quote:"Source evidence paragraph.", verification_status:"text_match" }] };
          return { results: [] };
        }
      };
    },
    async batch(statements) { calls.push(...statements); return statements.map(() => ({ success: true })); }
  };
}

test("persists session, sources, claims and only evidence linked to known sources", async () => {
  const db = mockD1();
  const result = await persistResearchSnapshot(db, {
    sessionId: "session-1", query: "test research", now: "2026-12-06T10:00:00Z",
    registry: { sources: [{ id:"s1", url:"https://example.com", title:"Example", domain:"example.com", sourceType:"primary", content:"Source evidence paragraph." }] },
    audit: { claims: [{ id:"c1", text:"A claim", status:"supported_but_review_freshness", evidence:[
      { sourceId:"s1", relation:"supports", quote:"Source evidence paragraph.", status:"text_match" },
      { sourceId:"missing", relation:"supports", quote:"not linked", status:"text_match" }
    ] }] }
  });
  assert.equal(result.savedSources, 1);
  assert.equal(result.savedClaims, 1);
  assert.equal(db.calls.length, 4);
  assert.ok(db.calls.some(call => call.sql.includes("INSERT INTO research_sessions")));
  assert.ok(db.calls.some(call => call.sql.includes("INSERT INTO research_sources")));
  assert.ok(db.calls.some(call => call.sql.includes("INSERT INTO research_claim_evidence")));
});

test("loads a saved snapshot with provenance and evidence", async () => {
  const snapshot = await loadResearchSnapshot(mockD1(), "session-1");
  assert.equal(snapshot.session.query, "test");
  assert.equal(snapshot.synthesis.status, "completed");
  assert.equal(snapshot.synthesis.summary, "Persisted synthesis");
  assert.equal(snapshot.registry.sources[0].id, "s1");
  assert.equal(snapshot.registry.sources[0].trust, "unrated");
  assert.equal(snapshot.audit.claims[0].evidence[0].sourceId, "s1");
});

test("returns null for a missing session", async () => {
  const db = mockD1();
  db.prepare = () => ({ bind(){return this;}, async first(){return null;} });
  assert.equal(await loadResearchSnapshot(db, "missing"), null);
});

test("rejects invalid D1 bindings and empty session IDs", async () => {
  await assert.rejects(() => persistResearchSnapshot({}, { sessionId:"s" }), /D1 binding/);
  await assert.rejects(() => persistResearchSnapshot(mockD1(), { sessionId:"" }), /sessionId/);
});

test("keeps D1 batch within 100 statements under maximum snapshot bounds", async () => {
  const db = mockD1();
  const sources = Array.from({ length: 30 }, (_, i) => ({
    id: "s" + i, url: "https://example.com/" + i, content: "source " + i
  }));
  const claims = Array.from({ length: 20 }, (_, i) => ({
    id: "c" + i, text: "claim " + i, evidence: [
      { sourceId: "s0", relation: "supports", quote: "evidence one", status: "text_match" },
      { sourceId: "s1", relation: "contradicts", quote: "evidence two", status: "text_match" },
      { sourceId: "s2", relation: "supports", quote: "evidence three", status: "text_match" }
    ]
  }));
  const result = await persistResearchSnapshot(db, {
    sessionId: "bounded-session", registry: { sources }, audit: { claims }
  });
  assert.equal(result.savedSources, 30);
  assert.equal(result.savedClaims, 20);
  assert.equal(db.calls.length, 91);
  assert.ok(db.calls.length <= 100);
});
