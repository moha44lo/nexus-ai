const MAX_HYPOTHESES = 100;
const MAX_EVIDENCE_REFS = 20;
const REQUIRED_INDEPENDENT_UNITS = 2;
const clean = (value, max = 300) => String(value ?? "").trim().slice(0, max);

function addSignal(unit, signal, ref) {
  if (signal === "supports") unit.supports = true;
  else if (signal === "contradicts") unit.contradicts = true;
  else unit.uncertain = true;
  if (ref && unit.refs.length < MAX_EVIDENCE_REFS) unit.refs.push(ref);
}

function researchSignal(item) {
  const status = clean(item.auditStatus, 80).toLowerCase();
  if (status === "conflicted") return "conflicted";
  if (status === "contradicted") return "contradicts";
  if (status === "supported_text_match") return "supports";
  // A text match with stale/unknown freshness is not promoted to verified support.
  return "uncertain";
}

/**
 * Deterministic evidence assessment. It groups all claims from one research run
 * into a single independent unit, preventing a single run from inflating support.
 * The output is a recommendation only; it never writes to the cognitive store.
 */
export function evaluateHypothesis(hypothesis = {}, experiments = []) {
  const evidence = Array.isArray(hypothesis.evidence) ? hypothesis.evidence : [];
  const units = new Map();

  for (const item of evidence) {
    if (!item || typeof item !== "object") continue;
    const researchRunId = clean(item.researchRunId, 100);
    const experimentId = clean(item.experimentId, 100);
    const key = researchRunId ? "research:" + researchRunId : experimentId ? "experiment:" + experimentId : "";
    if (!key) continue;
    if (!units.has(key)) units.set(key, { id: key, type: researchRunId ? "research_run" : "experiment", supports: false, contradicts: false, uncertain: false, refs: [] });
    const unit = units.get(key);
    if (researchRunId) {
      const signal = researchSignal(item);
      if (signal === "conflicted") {
        addSignal(unit, "supports", { researchRunId, claimId: clean(item.claimId, 100), status: "conflicted" });
        addSignal(unit, "contradicts", { researchRunId, claimId: clean(item.claimId, 100), status: "conflicted" });
      } else {
        addSignal(unit, signal, { researchRunId, claimId: clean(item.claimId, 100), status: clean(item.auditStatus, 80) });
      }
      const relations = Array.isArray(item.evidence) ? item.evidence : [];
      if (signal === "supports" || signal === "contradicts") {
        for (const source of relations) {
          if (source?.status === "text_match" && ["supports", "contradicts"].includes(source.relation)) {
            addSignal(unit, source.relation, { researchRunId, claimId: clean(item.claimId, 100), sourceId: clean(source.sourceId, 100) });
          }
        }
      }
    } else {
      const outcome = clean(item.outcome, 40).toLowerCase();
      addSignal(unit, outcome === "supports" ? "supports" : outcome === "contradicts" ? "contradicts" : "uncertain",
        { experimentId, outcome: outcome || "unknown" });
    }
  }

  // Also inspect experiment rows in case evidence was not attached to the hypothesis.
  for (const experiment of (Array.isArray(experiments) ? experiments : [])) {
    if (clean(experiment.hypothesis_id || experiment.hypothesisId, 100) !== clean(hypothesis.id, 100)) continue;
    const experimentId = clean(experiment.id, 100);
    const outcome = clean(experiment.result?.outcome, 40).toLowerCase();
    if (!experimentId || !outcome || !["supports", "contradicts", "inconclusive"].includes(outcome)) continue;
    const key = "experiment:" + experimentId;
    if (!units.has(key)) units.set(key, { id: key, type: "experiment", supports: false, contradicts: false, uncertain: false, refs: [] });
    const unit = units.get(key);
    addSignal(unit, outcome === "supports" ? "supports" : outcome === "contradicts" ? "contradicts" : "uncertain",
      { experimentId, outcome });
  }

  const rows = [...units.values()];
  const supporting = rows.filter(unit => unit.supports && !unit.contradicts && !unit.uncertain).length;
  const contradicting = rows.filter(unit => unit.contradicts && !unit.supports && !unit.uncertain).length;
  const mixed = rows.filter(unit => unit.supports && unit.contradicts).length;
  const uncertain = rows.filter(unit => unit.uncertain).length;
  let recommendation = "inconclusive";
  let rationale = "Es liegen noch keine auswertbaren Belege mit klarer Richtung vor.";

  if (supporting > 0 && contradicting > 0 || mixed > 0) {
    recommendation = "conflicted";
    rationale = "Mindestens ein unabhängiger Beleglauf enthält Gegenbelege oder unabhängige Belege weisen in unterschiedliche Richtungen.";
  } else if (supporting >= REQUIRED_INDEPENDENT_UNITS && contradicting === 0 && uncertain === 0) {
    recommendation = "supported";
    rationale = "Mindestens zwei unabhängige Belegeinheiten sprechen dafür; ungeklärte oder widersprechende Einheiten wurden nicht gefunden.";
  } else if (contradicting >= REQUIRED_INDEPENDENT_UNITS && supporting === 0 && uncertain === 0) {
    recommendation = "contradicted";
    rationale = "Mindestens zwei unabhängige Belegeinheiten sprechen dagegen; unterstützende Einheiten wurden nicht gefunden.";
  } else if (supporting + contradicting > 0) {
    recommendation = "needs_more_evidence";
    rationale = "Die Richtung ist bisher nur durch weniger als zwei unabhängige Belegeinheiten gestützt oder es liegen zusätzliche ungeklärte Einheiten vor.";
  } else if (uncertain > 0) {
    recommendation = "inconclusive";
    rationale = "Vorhandene Belege sind ungeprüft, nicht ausreichend textlich verifiziert oder ohne eindeutiges Ergebnis.";
  }

  return {
    hypothesisId: clean(hypothesis.id, 100),
    question: clean(hypothesis.question, 500),
    hypothesis: clean(hypothesis.hypothesis, 1200),
    currentStatus: clean(hypothesis.status, 40) || "unknown",
    recommendation,
    rationale,
    evidence: {
      independentUnits: rows.length,
      supportingUnits: supporting,
      contradictingUnits: contradicting,
      mixedUnits: mixed,
      uncertainUnits: uncertain,
      requiredIndependentUnits: REQUIRED_INDEPENDENT_UNITS,
      refs: rows.flatMap(unit => unit.refs).slice(0, MAX_EVIDENCE_REFS)
    },
    limitations: [
      "Eine textliche Übereinstimmung beweist nicht die Wahrheit einer Aussage.",
      "Mehrere Claims aus demselben Research-Lauf zählen als eine Belegeinheit.",
      "Unterschiedliche Research-Läufe können dieselben Quellen verwenden; echte Quellenunabhängigkeit ist damit nicht garantiert.",
      "Quellenqualität und methodische Verzerrungen benötigen weiterhin menschliche Prüfung.",
      "Die Empfehlung ändert den gespeicherten Hypothesenstatus nicht."
    ]
  };
}

export function evaluateCognitiveSnapshot(snapshot = {}) {
  const hypotheses = Array.isArray(snapshot.hypotheses) ? snapshot.hypotheses : [];
  const experiments = Array.isArray(snapshot.experiments) ? snapshot.experiments : [];
  const evaluations = hypotheses.slice(0, MAX_HYPOTHESES).map(item => evaluateHypothesis(item, experiments));
  const counts = evaluations.reduce((result, item) => {
    result[item.recommendation] = (result[item.recommendation] || 0) + 1;
    return result;
  }, {});
  return {
    mode: "read_only_preview",
    evaluatedAt: new Date().toISOString(),
    total: evaluations.length,
    counts,
    evaluations,
    safety: { databaseWrites: false, hypothesisStatusesChanged: false, experimentsExecuted: false, researchStarted: false }
  };
}
