import test from "node:test";
import assert from "node:assert/strict";
import { assessLearningStrategy, compareLearningStrategies } from "../src/meta-learning-engine.js";

const valid = {
  taskClass: "complex_reasoning", strategyId: "decompose_then_verify",
  description: "Aufgabe zerlegen und Teilresultate unabhängig prüfen.",
  sampleCount: 40, minimumSamples: 30, holdoutPassed: true, reproducible: true,
  gates: { testsPassed: true, securityReviewed: true, rollbackAvailable: true },
  metrics: [
    { name: "task_success_rate", baseline: 0.7, candidate: 0.82, weight: 0.7 },
    { name: "unsupported_claim_rate", direction: "lower_is_better", baseline: 0.12, candidate: 0.08, weight: 0.3 }
  ]
};

test("validated strategy experiment becomes a task-specific proposal only", () => {
  const result = assessLearningStrategy(valid);
  assert.equal(result.status, "eligible_for_human_review");
  assert.equal(result.decision, "proposal_only");
  assert.equal(result.autoPromoted, false);
  assert.ok(result.normalizedGain > 0);
});

test("insufficient evidence cannot promote a strategy", () => {
  const result = assessLearningStrategy({ ...valid, sampleCount: 3 });
  assert.equal(result.status, "insufficient_evidence");
  assert.equal(result.recommendation, "do_not_promote");
});

test("a regression in any tracked metric blocks promotion", () => {
  const result = assessLearningStrategy({
    ...valid,
    metrics: [...valid.metrics, { name: "latency", direction: "lower_is_better", baseline: 1, candidate: 1.2 }]
  });
  assert.equal(result.status, "regression_detected");
  assert.deepEqual(result.regressions, ["latency"]);
});

test("missing holdout, reproducibility or safety gates block promotion", () => {
  const result = assessLearningStrategy({ ...valid, holdoutPassed: false, gates: { testsPassed: true } });
  assert.equal(result.status, "blocked_validation");
});

test("protected areas are never eligible", () => {
  const result = assessLearningStrategy({ ...valid, area: "security" });
  assert.equal(result.status, "blocked_protected_area");
});

test("strategies are compared only within their task class", () => {
  const first = assessLearningStrategy(valid);
  const second = assessLearningStrategy({ ...valid, taskClass: "coding", strategyId: "test_first" });
  const groups = compareLearningStrategies([first, second]);
  assert.equal(groups.length, 2);
  assert.ok(groups.every(group => group.leadingCandidate));
});
