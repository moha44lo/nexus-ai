import test from "node:test";
import assert from "node:assert/strict";
import { analyzeLearningGaps } from "../src/learning-controller.js";

test("finds missing evidence for open hypotheses", () => {
  const result = analyzeLearningGaps({ hypotheses: [{ id: "h1", question: "Warum?", hypothesis: "A wirkt.", status: "open", evidence: [] }] });
  assert.equal(result.total, 1);
  assert.equal(result.gaps[0].kind, "missing_evidence");
  assert.equal(result.gaps[0].relatedHypothesisId, "h1");
});

test("prioritizes conflicts above missing evidence", () => {
  const result = analyzeLearningGaps({ hypotheses: [
    { id: "h1", question: "Q1", status: "open", evidence: [] },
    { id: "h2", question: "Q2", status: "open", evidence: [{ researchRunId: "r1", claimId: "c1", claim: "Konflikt", auditStatus: "conflicting", evidence: [{ relation: "contradicts" }] }] }
  ] });
  assert.equal(result.gaps[0].kind, "conflicting_evidence");
  assert.equal(result.gaps[1].kind, "missing_evidence");
});

test("creates review work for failed experiments without executing them", () => {
  const result = analyzeLearningGaps({ experiments: [{ id: "e1", title: "Testlauf", status: "failed", result: { summary: "Messung unvollständig" } }] });
  assert.equal(result.gaps[0].kind, "failed_experiment");
  assert.equal(result.safety.experimentsExecuted, false);
});

test("does not produce gaps for archived hypotheses or completed experiments", () => {
  const result = analyzeLearningGaps({
    hypotheses: [{ id: "h1", question: "Q", status: "archived", evidence: [] }],
    experiments: [{ id: "e1", title: "Done", status: "completed" }]
  });
  assert.equal(result.total, 0);
});

test("bounds and sorts output deterministically", () => {
  const hypotheses = Array.from({ length: 70 }, (_, i) => ({ id: "h" + i, question: "Q" + i, status: "open", evidence: [] }));
  const result = analyzeLearningGaps({ hypotheses });
  assert.equal(result.gaps.length, 50);
  assert.ok(result.gaps.every((gap, i, all) => i === 0 || all[i - 1].priority >= gap.priority));
  assert.equal(result.mode, "read_only");
});
