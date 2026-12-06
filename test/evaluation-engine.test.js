import test from "node:test";
import assert from "node:assert/strict";
import { evaluateHypothesis, evaluateCognitiveSnapshot } from "../src/evaluation-engine.js";

const research = (run, claim, auditStatus, relations = []) => ({
  researchRunId: run, claimId: claim, claim: "Aussage " + claim, auditStatus,
  evidence: relations.map((relation, i) => ({ sourceId: "s" + i, relation, status: "text_match" }))
});

test("two independent research runs support a hypothesis", () => {
  const result = evaluateHypothesis({ id: "h1", status: "open", evidence: [
    research("r1", "c1", "supported_text_match", ["supports"]),
    research("r2", "c2", "supported_text_match", ["supports"])
  ] });
  assert.equal(result.recommendation, "supported");
  assert.equal(result.evidence.supportingUnits, 2);
});

test("many claims from one run count as one independent unit", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    research("r1", "c1", "supported_text_match", ["supports"]),
    research("r1", "c2", "supported_text_match", ["supports"]),
    research("r1", "c3", "supported_text_match", ["supports"])
  ] });
  assert.equal(result.recommendation, "needs_more_evidence");
  assert.equal(result.evidence.independentUnits, 1);
});

test("conflicting claims remain visible instead of being averaged away", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    research("r1", "c1", "supported_text_match", ["supports"]),
    research("r2", "c2", "contradicted", ["contradicts"])
  ] });
  assert.equal(result.recommendation, "conflicted");
});

test("two independent experiment outcomes can contradict", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    { experimentId: "e1", outcome: "contradicts" },
    { experimentId: "e2", outcome: "contradicts" }
  ] });
  assert.equal(result.recommendation, "contradicted");
});

test("unverified and stale evidence is not promoted to support", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    research("r1", "c1", "supported_but_review_freshness", ["supports"])
  ] });
  assert.equal(result.recommendation, "inconclusive");
  assert.equal(result.evidence.uncertainUnits, 1);
});

test("experiment rows are considered without duplicate counting", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    { experimentId: "e1", outcome: "supports" }
  ] }, [{ id: "e1", hypothesis_id: "h1", result: { outcome: "supports" } }]);
  assert.equal(result.evidence.independentUnits, 1);
});

test("uncertain runs prevent a supported recommendation", () => {
  const result = evaluateHypothesis({ id: "h1", evidence: [
    research("r1", "c1", "supported_text_match", ["supports"]),
    research("r2", "c2", "supported_text_match", ["supports"]),
    research("r3", "c3", "needs_review")
  ] });
  assert.equal(result.recommendation, "needs_more_evidence");
  assert.equal(result.evidence.uncertainUnits, 1);
});

test("snapshot preview is bounded and never changes statuses", () => {
  const snapshot = { hypotheses: [{ id: "h1", status: "open", evidence: [] }] };
  const result = evaluateCognitiveSnapshot(snapshot);
  assert.equal(result.mode, "read_only_preview");
  assert.equal(result.evaluations[0].currentStatus, "open");
  assert.equal(result.safety.databaseWrites, false);
  assert.equal(snapshot.hypotheses[0].status, "open");
});
