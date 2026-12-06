import test from "node:test";
import assert from "node:assert/strict";
import { runLiveResearch } from "../src/research-live.js";

test("searches, summarizes, audits and returns provenance-backed sources", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ success: true, data: { web: [
      { title: "Official page", url: "https://example.com/official", description: "The product launched in 2025 and supports encrypted backups." },
      { title: "Second source", url: "https://other.example/report", description: "Independent reporting confirms the product launched in 2025." }
    ] } }) };
  };
  const ai = async messages => {
    const prompt = JSON.parse(messages[1].content);
    assert.equal(prompt.sources.length, 2);
    return JSON.stringify({
      summary: "The sources indicate a 2025 launch.",
      findings: ["The product launched in 2025."],
      claims: [{ id: "c1", text: "The product launched in 2025.", evidence: [
        { sourceId: "web-1", relation: "supports", quote: "The product launched in 2025" }
      ] }]
    });
  };
  const result = await runLiveResearch({ query: "Product launch date", apiKey: "test-key", ai, fetchImpl, now: new Date("2026-12-06T12:00:00Z") });
  assert.equal(request.url, "https://api.firecrawl.dev/v2/search");
  assert.equal(request.options.headers.Authorization, "Bearer test-key");
  assert.equal(result.registry.sourceCount, 2);
  assert.equal(result.audit.claims[0].status, "supported_text_match");
  assert.equal(result.status, "completed");
});

test("rejects unsuccessful provider calls and empty results", async () => {
  const ai = async () => "{}";
  await assert.rejects(() => runLiveResearch({
    query: "Research query", ai, fetchImpl: async () => ({ ok: false, status: 429, text: async () => "rate limited" })
  }), /429/);
  await assert.rejects(() => runLiveResearch({
    query: "Research query", ai, fetchImpl: async () => ({ ok: true, json: async () => ({ success: true, data: { web: [] } }) })
  }), /no usable web sources/);
});

test("does not accept invalid model JSON", async () => {
  await assert.rejects(() => runLiveResearch({
    query: "Research query",
    fetchImpl: async () => ({ ok: true, json: async () => ({ success: true, data: { web: [{ url: "https://example.com", description: "A sufficiently useful source excerpt." }] } }) }),
    ai: async () => "not json"
  }), /no valid JSON/);
});
