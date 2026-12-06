import test from "node:test";
import assert from "node:assert/strict";
import { canonicalizeSourceUrl, buildSourceRegistry, auditResearchClaims } from "../src/research-engine.js";

test("canonicalizes URLs and removes common tracking parameters", () => {
  assert.equal(canonicalizeSourceUrl("https://Example.com/path/?utm_source=x&b=2&a=1#section"), "https://example.com/path?a=1&b=2");
  assert.equal(canonicalizeSourceUrl("javascript:alert(1)"), null);
  assert.equal(canonicalizeSourceUrl("https://user:pass@example.com"), null);
});

test("deduplicates sources and keeps bounded provenance", () => {
  const registry = buildSourceRegistry([
    { id: "a", url: "https://example.com/a?utm_campaign=x", title: "Page", content: "Primary evidence text", fetchedAt: "2026-12-01T00:00:00Z", sourceType: "primary" },
    { id: "b", url: "https://example.com/a", title: "Duplicate", content: "duplicate" },
    { id: "bad", url: "file:///etc/passwd", content: "not accepted" }
  ], { now: "2026-12-06T00:00:00Z" });
  assert.equal(registry.sourceCount, 1);
  assert.equal(registry.sources[0].id, "a");
  assert.equal(registry.sources[0].freshness, "current");
  assert.equal(registry.sources[0].trust, "unrated");
  assert.equal(registry.sources[0].contentHandling, "untrusted_source_data");
});

test("marks old or undated sources as stale or unknown", () => {
  const registry = buildSourceRegistry([
    { id: "old", url: "https://old.example/page", content: "old", publishedAt: "2020-01-01" },
    { id: "unknown", url: "https://unknown.example/page", content: "unknown" }
  ], { now: "2026-12-06T00:00:00Z" });
  assert.equal(registry.sources[0].freshness, "stale");
  assert.equal(registry.sources[1].freshness, "unknown");
});

test("distinguishes text-supported, unsupported and conflicting claims", () => {
  const registry = buildSourceRegistry([
    { id: "one", url: "https://one.example", content: "The service launched in 2025 and supports encrypted backups.", fetchedAt: "2026-12-01" },
    { id: "two", url: "https://two.example", content: "The service did not launch in 2025 according to its public release notes.", fetchedAt: "2026-12-02" }
  ], { now: "2026-12-06" });
  const result = auditResearchClaims([
    { id: "c1", text: "The service launched in 2025.", evidence: [{ sourceId: "one", relation: "supports", quote: "The service launched in 2025" }] },
    { id: "c2", text: "A claim with no sources.", evidence: [] },
    { id: "c3", text: "Launch date is disputed.", evidence: [
      { sourceId: "one", relation: "supports", quote: "The service launched in 2025" },
      { sourceId: "two", relation: "contradicts", quote: "did not launch in 2025 according to its public release notes" }
    ] }
  ], registry);
  assert.equal(result.claims[0].status, "supported_text_match");
  assert.equal(result.claims[1].status, "unsupported");
  assert.equal(result.claims[2].status, "conflicted");
});

test("does not accept fabricated or too-short quotations as grounded", () => {
  const registry = buildSourceRegistry([{ id: "s", url: "https://example.com", content: "The official page describes the service." }]);
  const result = auditResearchClaims([{ text: "Claim", evidence: [{ sourceId: "s", quote: "totally invented quote" }] }], registry);
  assert.equal(result.claims[0].status, "needs_review");
});

test("caps sources and total content", () => {
  const sources = Array.from({ length: 40 }, (_, i) => ({ id: String(i), url: "https://example.com/" + i, content: "x".repeat(10000) }));
  const registry = buildSourceRegistry(sources, { maxSources: 3, maxContentChars: 500, maxTotalChars: 1200 });
  assert.equal(registry.sourceCount, 3);
  assert.ok(registry.contentChars <= 1200);
});
