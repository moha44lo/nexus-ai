import test from "node:test";
import assert from "node:assert/strict";
import { assessEvolutionCandidate, summarizeEvolutionSignals } from "../src/evolution-engine.js";

const valid = {
  area: "memory", title: "Retrieval Ranking v2", rationale: "Verbessert die Trefferqualität.",
  metricName: "relevance_at_5", baseline: 0.7, candidate: 0.8,
  sampleCount: 30, minimumSamples: 20,
  gates: { testsPassed: true, securityReviewed: true, rollbackAvailable: true }
};

test("measured improvement becomes a review proposal, never an automatic change", () => {
  const result = assessEvolutionCandidate(valid);
  assert.equal(result.status, "eligible_for_human_review");
  assert.equal(result.decision, "proposal_only");
  assert.equal(result.autoApplied, false);
  assert.ok(result.delta > 0);
});

test("insufficient samples cannot qualify as an improvement", () => {
  const result = assessEvolutionCandidate({ ...valid, sampleCount: 2 });
  assert.equal(result.status, "insufficient_evidence");
});

test("missing test, security, or rollback gates block review", () => {
  const result = assessEvolutionCandidate({ ...valid, gates: { testsPassed: true } });
  assert.equal(result.status, "blocked_missing_gates");
  assert.deepEqual(result.missingGates, ["securityReviewed", "rollbackAvailable"]);
});

test("protected areas are blocked regardless of metric gain", () => {
  const result = assessEvolutionCandidate({ ...valid, area: "security" });
  assert.equal(result.status, "blocked_protected_area");
});

test("lower-is-better metrics are evaluated in the correct direction", () => {
  const result = assessEvolutionCandidate({ ...valid, metricName: "error_rate", direction: "lower_is_better", baseline: 0.2, candidate: 0.1 });
  assert.equal(result.status, "eligible_for_human_review");
  assert.equal(result.delta, 0.1);
});

test("evolution summary avoids inventing a global intelligence score", () => {
  const result = summarizeEvolutionSignals([{ status: "eligible_for_human_review", evaluatedAt: "2026-12-07T00:00:00.000Z" }]);
  assert.equal(result.evaluated, 1);
  assert.equal(result.overallIntelligenceScore, null);
});
