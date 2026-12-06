import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSelfModel, normalizeObservation, normalizeHypothesis, normalizeExperiment, normalizeImprovementProposal, normalizeResearchEvidence } from "../src/cognitive-core.js";

test("self model states limits and does not claim consciousness", () => {
  const model = createInitialSelfModel();
  assert.equal(model.system, "NEXUS");
  assert.equal(model.consciousnessAssessment, "not_established");
  assert.ok(model.knownLimits.some(item => item.includes("kein Nachweis")));
});
test("observation normalization validates source and confidence", () => {
  const item = normalizeObservation({ content: "Messwert aufgenommen", source: "research", confidence: 0.8 });
  assert.equal(item.source, "research");
  assert.equal(item.confidence, 0.8);
  assert.throws(() => normalizeObservation({ content: "x", source: "unknown" }), /quelle/i);
  assert.throws(() => normalizeObservation({ content: "x", confidence: 1.1 }), /Konfidenz/);
});
test("hypothesis requires a question and a hypothesis", () => {
  const item = normalizeHypothesis({ question: "Welche Variable beeinflusst das Ergebnis?", hypothesis: "Variable A erhöht den Messwert.", confidence: 0.6 });
  assert.equal(item.status, "open");
  assert.deepEqual(item.evidence, []);
  assert.throws(() => normalizeHypothesis({ question: "Warum?" }), /Hypothese/);
});
test("experiments only accept bounded offline modes", () => {
  const item = normalizeExperiment({ hypothesisId: "hyp-1", title: "Kontrollvergleich", design: "Zwei Datensätze unter gleichen Bedingungen vergleichen." });
  assert.equal(item.mode, "offline_analysis");
  assert.equal(item.status, "proposed");
  assert.throws(() => normalizeExperiment({ hypothesisId: "hyp-1", title: "External", design: "Run arbitrary command", mode: "shell" }), /nicht erlaubt/);
});
test("improvement proposals are proposals, never self-applied changes", () => {
  const item = normalizeImprovementProposal({ title: "Besseres Evaluationsset", area: "evaluation", rationale: "Mehr Randfälle testen.", proposedChange: "Ein versioniertes Testszenario ergänzen." });
  assert.equal(item.status, "proposed");
  assert.throws(() => normalizeImprovementProposal({ title: "x", area: "code_execution", rationale: "x", proposedChange: "x" }), /Verbesserungsbereich/);
});

test("research evidence is normalized with provenance and never auto-promotes a hypothesis", () => {
  const evidence = normalizeResearchEvidence({
    id: "run-42",
    status: "review_required",
    claims: [{
      id: "claim-1",
      text: "Aussage aus Recherche",
      status: "supported",
      evidence: [{ sourceId: "source-1", relation: "supports", quote: "Originalzitat" }]
    }]
  });
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].researchRunId, "run-42");
  assert.equal(evidence[0].evidence[0].sourceId, "source-1");
  assert.equal(evidence[0].evidence[0].relation, "supports");
  assert.deepEqual(normalizeResearchEvidence({ id: "run-empty", claims: [] }), []);\n  assert.throws(() => normalizeResearchEvidence({ claims: [] }), /Research-Lauf fehlt/);
});
