const PROTECTED_AREAS = new Set(["security", "permissions", "credentials", "production_deployment", "safety_policy"]);
const MAX_METRICS = 12;

function text(value, label, max = 180) {
  const result = String(value ?? "").trim();
  if (!result) throw new Error(label + " fehlt.");
  return result.slice(0, max);
}
function number(value, label) {
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error(label + " muss eine endliche Zahl sein.");
  return result;
}

/**
 * Evaluate a learning-strategy experiment for one task class.
 * This produces a recommendation only: it never changes the active strategy.
 */
export function assessLearningStrategy(input = {}) {
  const taskClass = text(input.taskClass, "Aufgabenklasse", 80).toLowerCase();
  const strategyId = text(input.strategyId, "Strategie-ID", 100);
  const description = text(input.description, "Beschreibung", 800);
  const sampleCount = Math.floor(number(input.sampleCount ?? 0, "Stichprobengrösse"));
  const minimumSamples = Math.max(2, Math.min(10000, Math.floor(number(input.minimumSamples ?? 20, "Mindeststichprobe"))));
  const metrics = Array.isArray(input.metrics) ? input.metrics.slice(0, MAX_METRICS) : [];
  if (!metrics.length) throw new Error("Mindestens eine Bewertungsmetrik ist erforderlich.");

  const evaluated = metrics.map((metric, index) => {
    const name = text(metric.name, "Metrik " + (index + 1), 80);
    const direction = metric.direction === "lower_is_better" ? "lower_is_better" : "higher_is_better";
    const baseline = number(metric.baseline, name + " Baseline");
    const candidate = number(metric.candidate, name + " Kandidat");
    const weight = Math.max(0, Math.min(1, number(metric.weight ?? 1, name + " Gewicht")));
    const gain = direction === "higher_is_better" ? candidate - baseline : baseline - candidate;
    return { name, direction, baseline, candidate, gain, weight, regressed: gain < 0 };
  });

  const holdoutPassed = input.holdoutPassed === true;
  const reproducible = input.reproducible === true;
  const gates = input.gates || {};
  const missingGates = ["testsPassed", "securityReviewed", "rollbackAvailable"]
    .filter(key => gates[key] !== true);
  const protectedArea = PROTECTED_AREAS.has(String(input.area || "").toLowerCase());
  const weightedGain = evaluated.reduce((sum, metric) => sum + metric.gain * metric.weight, 0);
  const totalWeight = evaluated.reduce((sum, metric) => sum + metric.weight, 0);
  const normalizedGain = totalWeight > 0 ? weightedGain / totalWeight : 0;
  const regressions = evaluated.filter(metric => metric.regressed).map(metric => metric.name);

  let status = "eligible_for_human_review";
  let reason = "Ergebnisse sind für eine aufgabenspezifische menschliche Prüfung geeignet.";
  if (protectedArea) {
    status = "blocked_protected_area";
    reason = "Geschützte Systembereiche dürfen nicht durch Meta-Learning verändert werden.";
  } else if (sampleCount < minimumSamples) {
    status = "insufficient_evidence";
    reason = "Die Stichprobe ist zu klein.";
  } else if (!holdoutPassed || !reproducible || missingGates.length) {
    status = "blocked_validation";
    reason = "Holdout, Reproduzierbarkeit oder erforderliche Sicherheitsprüfungen fehlen.";
  } else if (regressions.length) {
    status = "regression_detected";
    reason = "Mindestens eine Nebenmetrik verschlechtert sich: " + regressions.join(", ") + ".";
  } else if (normalizedGain <= 0) {
    status = "no_measured_gain";
    reason = "Es wurde kein positiver gewichteter Leistungsgewinn gemessen.";
  }

  return {
    id: crypto.randomUUID(), taskClass, strategyId, description,
    sampleCount, minimumSamples, metrics: evaluated,
    weightedGain, normalizedGain, regressions, missingGates,
    holdoutPassed, reproducible, status, reason,
    recommendation: status === "eligible_for_human_review" ? "consider_for_task_class_only" : "do_not_promote",
    decision: "proposal_only", autoPromoted: false,
    evaluatedAt: new Date().toISOString()
  };
}

/**
 * Compare recorded strategy assessments within the same task class.
 * No universal winner or global intelligence score is produced.
 */
export function compareLearningStrategies(assessments = []) {
  if (!Array.isArray(assessments)) throw new Error("Bewertungen müssen eine Liste sein.");
  const valid = assessments.filter(item => item && typeof item.taskClass === "string" && typeof item.strategyId === "string");
  const groups = new Map();
  for (const item of valid) {
    const key = item.taskClass.toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()].map(([taskClass, items]) => {
    const eligible = items.filter(item => item.status === "eligible_for_human_review" && item.recommendation === "consider_for_task_class_only");
    eligible.sort((a, b) => Number(b.normalizedGain) - Number(a.normalizedGain));
    return {
      taskClass,
      experiments: items.length,
      eligibleStrategies: eligible.length,
      leadingCandidate: eligible[0] ? { strategyId: eligible[0].strategyId, normalizedGain: eligible[0].normalizedGain } : null,
      status: eligible.length ? "candidate_for_human_review" : "no_qualified_candidate",
      note: "Vergleich gilt nur für diese Aufgabenklasse und ersetzt keine unabhängige Prüfung."
    };
  });
}
