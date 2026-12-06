import test from "node:test";
import assert from "node:assert/strict";
import { rankApprovedMemories, retrieveApprovedMemories } from "../src/memory-retrieval.js";

test("ranks only relevant approved facts and caps the result count", () => {
  const rows = [
    { id: "1", fact: "NEXUS uses Cloudflare Workers and D1", updated_at: "2026-12-01" },
    { id: "2", fact: "User prefers written commands and no voice features", updated_at: "2026-12-02" },
    { id: "3", fact: "A random unrelated note", updated_at: "2026-12-03" }
  ];
  const ranked = rankApprovedMemories("NEXUS Cloudflare architecture", rows, 1);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, "1");
});

test("returns no facts for an empty or stop-word-only query", () => {
  assert.deepEqual(rankApprovedMemories("und mit aber", [{ fact: "NEXUS architecture" }]), []);
});

test("memory database failures do not fail task preparation", async () => {
  const result = await retrieveApprovedMemories({ prepare() { throw new Error("D1 unavailable"); } }, "NEXUS");
  assert.deepEqual(result, []);
});

test("loads approved facts from the existing memory_facts table", async () => {
  const db = { prepare(sql) {
    assert.match(sql, /FROM memory_facts/);
    return { async all() { return { results: [{ id: "m1", fact: "NEXUS uses Cloudflare", category: "project", updated_at: "2026-12-01" }] }; } };
  } };
  const result = await retrieveApprovedMemories(db, "NEXUS Cloudflare");
  assert.equal(result[0].id, "m1");
});
