import test from "node:test";
import assert from "node:assert/strict";
import { saveResearchRun, getResearchRun, listResearchRuns } from "../src/research-store.js";

function fakeD1(seed = {}) {
  const state = { runs: new Map(seed.runs || []), sources: [], claims: [], statements: [] };
  const db = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          state.statements.push({ sql, values: this.values });
          if (sql.startsWith("SELECT * FROM research_runs")) return state.runs.get(this.values[0]) || null;
          return null;
        },
        async all() {
          state.statements.push({ sql, values: this.values });
          if (sql.includes("FROM research_sources")) return { results: state.sources.filter(x => x.run_id === this.values[0]) };
          if (sql.includes("FROM research_claims")) return { results: state.claims.filter(x => x.run_id === this.values[0]) };
          if (sql.includes("FROM research_runs")) return { results: [...state.runs.values()].slice(0, this.values.at(-1)) };
          return { results: [] };
        }
      };
    },
    async batch(statements) {
      state.statements.push(...statements.map(s => ({ sql: s.sql, values: s.values })));
      for (const statement of statements) {
        const v = statement.values;
        if (statement.sql.startsWith("INSERT INTO research_runs")) {
          state.runs.set(v[0], { id: v[0], title: v[1], query: v[2], status: v[3], summary: v[4], registry_json: v[5], audit_json: v[6], created_at: v[7], updated_at: v[8] });
        } else if (statement.sql.startsWith("DELETE FROM research_sources")) {
          state.sources = state.sources.filter(x => x.run_id !== v[0]);
        } else if (statement.sql.startsWith("DELETE FROM research_claims")) {
          state.claims = state.claims.filter(x => x.run_id !== v[0]);
        } else if (statement.sql.startsWith("INSERT INTO research_sources")) {
          state.sources.push({ id: v[0], run_id: v[1], url: v[2], domain: v[3], title: v[4], source_type: v[5], fetched_at: v[6], published_at: v[7], freshness: v[8], content: v[9], content_truncated: v[10] });
        } else if (statement.sql.startsWith("INSERT INTO research_claims")) {
          state.claims.push({ id: v[0], run_id: v[1], text: v[2], status: v[3], evidence_json: v[4] });
        }
      }
      return [];
    }
  };
  return { db, state };
}

test("persists a bounded research run and retrieves sources and audited claims", async () => {
  const { db, state } = fakeD1();
  const input = {
    id: "run-1", title: "Test", query: "Research question", status: "completed",
    registry: { version: "1.0", sources: [{ id: "s1", url: "https://example.com", domain: "example.com", title: "Source", content: "Evidence passage", freshness: "current" }] },
    audit: { claims: [{ id: "c1", text: "A claim", status: "supported_text_match", evidence: [{ sourceId: "s1" }] }] }
  };
  const saved = await saveResearchRun(db, input);
  assert.equal(saved.sourceCount, 1);
  assert.equal(saved.claimCount, 1);
  const loaded = await getResearchRun(db, "run-1");
  assert.equal(loaded.sources[0].url, "https://example.com");
  assert.equal(loaded.claims[0].status, "supported_text_match");
  assert.equal(state.runs.size, 1);
});

test("rejects missing D1 and oversized serialized payloads", async () => {
  await assert.rejects(() => saveResearchRun(null, { id: "x" }), /D1 binding/);
  const { db } = fakeD1();
  await assert.rejects(() => saveResearchRun(db, { id: "x", registry: { data: "x".repeat(190000) } }), /storage limit/);
});

test("lists recent runs with a bounded page size", async () => {
  const { db, state } = fakeD1();
  state.runs.set("one", { id: "one", title: "One", created_at: "2026-12-06" });
  const rows = await listResearchRuns(db, { limit: 500 });
  assert.equal(rows.length, 1);
});
