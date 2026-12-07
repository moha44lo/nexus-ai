const PROTECTED_AREAS = new Set(["security", "permissions", "credentials", "production_deployment", "safety_policy"]);
const MAX_METRICS = 20;

function finite(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(label + " muss eine endliche Zahl sein.");
  return number;
}
function boundedText(value, label, max = 240) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(label + " fehlt.");
  return text.slice(0, max);
}

/**
 * Assess a proposed evolution using measured baseline/candidate scores.
 * Scores are comparative signals, not proof of general intelligence.
 * This function never applies changes or grants permissions.
 */
export function assessEvolutionCandidate(input = {}) {
  const area = boundedText(input.area, "Bereich", 80).toLowerCase();
  const title = boundedText(input.title, "Titel", 180);
  const rationale = boundedText(input.rationale, "Begründung", 1200);
  const metricName = boundedText(input.metricName, "Metrik", 100);
  const direction = input.direction === "lower_is_better" ? "lower_is_better" : "higher_is_better";
  const baseline = finite(input.baseline, "Baseline");
  const candidate = finite(input.candidate, "Kandidatenwert");
  const sampleCount = Math.floor(finite(input.sampleCount ?? 0, "Stichprobengrösse"));
  const minimumSamples = Math.max(1, Math.min(10000, Math.floor(finite(input.minimumSamples ?? 10, "Mindeststichprobe"))));
  const tolerance = Math.max(0, Math.min(1, finite(input.regressionTolerance ?? 0, "Regressionstoleranz")));
  const gates = input.gates || {};
  const requiredGates = ["testsPassed", "securityReviewed", "rollbackAvailable"];
  const missingGates = requiredGates.filter(key => gates[key] !== true);
  const protectedArea = PROTECTED_AREAS.has(area);
  const delta = direction === "higher_is_better" ? candidate - baseline : baseline - candidate;
  const relativeGain = baseline === 0 ? null : delta / Math.abs(baseline);
  let status = "eligible_for_human_review";
  let reason = "Messbare Verbesserung; Freigabe und unabhängige Prüfung bleiben erforderlich.";

  if (protectedArea) {
    status = "blocked_protected_area";
    reason = "Dieser Bereich darf nicht durch den Evolution Controller verändert werden.";
  } else if (sampleCount < minimumSamples) {
    status = "insufficient_evidence";
    reason = "Zu wenige Messungen für eine belastbare Bewertung.";
  } else if (missingGates.length) {
    status = "blocked_missing_gates";
    reason = "Erforderliche Prüfungen fehlen: " + missingGates.join(", ") + ".";
  } else if (delta <= 0) {
    status = "no_improvement";
    reason = "Die Kandidatenversion verbessert die gewählte Metrik nicht.";
  } else if (relativeGain !== null && relativeGain < -tolerance) {
    status = "regression_detected";
    reason = "Die Kandidatenversion überschreitet die erlaubte Regression.";
  }

  return {
    id: crypto.randomUUID(),
    title, area, rationale, metricName, direction,
    baseline, candidate, delta, relativeGain, sampleCount, minimumSamples,
    status, reason, missingGates,
    decision: "proposal_only",
    autoApplied: false,
    evaluatedAt: new Date().toISOString()
  };
}

/** Summarize a bounded set of evaluation results without inventing a global score. */
export function summarizeEvolutionSignals(results = []) {
  if (!Array.isArray(results)) throw new Error("Ergebnisse müssen eine Liste sein.");
  const bounded = results.slice(-MAX_METRICS);
  const counts = { eligible_for_human_review: 0, insufficient_evidence: 0, blocked: 0, other: 0 };
  for (const item of bounded) {
    if (item?.status === "eligible_for_human_review") counts.eligible_for_human_review++;
    else if (item?.status === "insufficient_evidence") counts.insufficient_evidence++;
    else if (String(item?.status || "").startsWith("blocked_")) counts.blocked++;
    else counts.other++;
  }
  return {
    evaluated: bounded.length,
    counts,
    latestEvaluationAt: bounded.at(-1)?.evaluatedAt || null,
    overallIntelligenceScore: null,
    note: "Einzelmetriken sind kontextgebunden; daraus wird kein unbelegter globaler Intelligenzwert abgeleitet."
  };
}
