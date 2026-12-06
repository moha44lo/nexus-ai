import test from "node:test";
import assert from "node:assert/strict";
import { buildReasoningFrame, assessReasoningOutcome } from "../src/reasoning-engine.js";
test("builds a research frame and source verification checklist", () => {
  const frame = buildReasoningFrame("Recherchiere die neuesten Cloudflare Workers Funktionen und gib Quellen an.");
  assert.equal(frame.taskType, "research");
  assert.ok(frame.verificationChecklist.some(item => item.includes("Quellen")));
  assert.equal(frame.riskLevel, "standard");
});
test("detects constraints and actions requiring review", () => {
  const frame = buildReasoningFrame("Veröffentliche den Beitrag heute und sende eine Nachricht. Budget maximal 50 CHF.");
  assert.equal(frame.riskLevel, "review_required");
  assert.ok(frame.riskFlags.includes("external_communication"));
  assert.ok(frame.constraints.some(item => item.type === "budget"));
});
test("flags ambiguous tasks without inventing a plan", () => {
  const frame = buildReasoningFrame("Mach mal");
  assert.equal(frame.ambiguity, "possible");
  assert.equal(frame.objectives.length, 1);
});
test("outcome assessment flags missing research sources", () => {
  const frame = buildReasoningFrame("Recherchiere die besten Anbieter und nenne Quellen.");
  const result = assessReasoningOutcome(frame, "Hier ist eine allgemeine Zusammenfassung ohne Belege.", []);
  assert.ok(result.issues.includes("research_sources_not_detected"));
  assert.equal(result.passed, false);
});
test("outcome assessment passes a complete general answer", () => {
  const frame = buildReasoningFrame("Erkläre mir, wie D1 funktioniert.");
  const result = assessReasoningOutcome(frame, "D1 ist die serverlose SQL-Datenbank von Cloudflare.", [{status:"completed"}]);
  assert.equal(result.passed, true);
  assert.equal(result.completedReports, 1);
});
