const MAX_GAPS = 50;
const text = (value, max = 500) => String(value ?? "").trim().slice(0, max);

function pushGap(gaps, gap) {
  if (!gap.title || !gap.rationale) return;
  gaps.push({
    id: gap.id,
    kind: gap.kind,
    priority: Math.max(1, Math.min(100, Math.round(gap.priority))),
    title: gap.title,
    question: gap.question,
    rationale: gap.rationale,
    relatedHypothesisId: gap.relatedHypothesisId || null,
    relatedExperimentId: gap.relatedExperimentId || null,
    evidenceRefs: Array.isArray(gap.evidenceRefs) ? gap.evidenceRefs.slice(0, 8) : [],
    nextAction: gap.nextAction
  });
}

/**
 * Deterministic, read-only learning-gap analysis.
 * It proposes questions and review work; it never changes hypothesis status,
 * launches research, runs experiments, or edits system behavior.
 */
export function analyzeLearningGaps(snapshot = {}) {
  const hypotheses = Array.isArray(snapshot.hypotheses) ? snapshot.hypotheses : [];
  const experiments = Array.isArray(snapshot.experiments) ? snapshot.experiments : [];
  const gaps = [];

  for (const hypothesis of hypotheses.slice(0, 100)) {
    const id = text(hypothesis.id, 100);
    const question = text(hypothesis.question, 500);
    const statement = text(hypothesis.hypothesis, 500);
    if (id && hypothesis.status !== "archived") {
      const evidence = Array.isArray(hypothesis.evidence) ? hypothesis.evidence : [];
      const research = evidence.filter(item => item && item.researchRunId);
      const contradictions = research.filter(item =>
        ["conflicted", "contradicted"].includes(String(item.auditStatus || "").toLowerCase()) ||
        (Array.isArray(item.evidence) && item.evidence.some(source => source.relation === "contradicts"))
      );
      const unsupported = research.filter(item =>
        ["unsupported", "needs_review", "unverified", "supported_but_review_freshness"].includes(String(item.auditStatus || "").toLowerCase())
      );

      if (hypothesis.status === "open" && research.length === 0 && evidence.length === 0) {
        pushGap(gaps, {
          id: "gap-research-" + id, kind: "missing_evidence", priority: 88,
          title: "Belege für offene Hypothese fehlen",
          question: question || "Welche Belege könnten diese Hypothese prüfen?",
          rationale: statement ? "Die Hypothese ist offen und enthält noch keine verknüpften Belege: " + statement : "Die offene Hypothese hat noch keine verknüpften Belege.",
          relatedHypothesisId: id, nextAction: "Gezielte Recherche mit mindestens zwei unabhängigen Quellen planen."
        });
      }

      for (const item of contradictions.slice(0, 5)) {
        pushGap(gaps, {
          id: "gap-conflict-" + id + "-" + text(item.claimId, 60),
          kind: "conflicting_evidence", priority: 96,
          title: "Widersprüchliche Belege prüfen",
          question: "Welche Quelle und welche Bedingungen erklären den Widerspruch?",
          rationale: text(item.claim, 450) || "Ein Research-Beleg enthält widersprüchliche Hinweise.",
          relatedHypothesisId: id,
          evidenceRefs: [{ researchRunId: text(item.researchRunId, 100), claimId: text(item.claimId, 100) }],
          nextAction: "Quellenqualität, Aktualität und abweichende Bedingungen vergleichen."
        });
      }

      for (const item of unsupported.slice(0, 5)) {
        pushGap(gaps, {
          id: "gap-verify-" + id + "-" + text(item.claimId, 60),
          kind: "unverified_claim", priority: 72,
          title: "Ungeprüfte Research-Aussage verifizieren",
          question: "Lässt sich diese Aussage durch belastbare Primärquellen bestätigen?",
          rationale: text(item.claim, 450) || "Eine Research-Aussage benötigt eine unabhängige Prüfung.",
          relatedHypothesisId: id,
          evidenceRefs: [{ researchRunId: text(item.researchRunId, 100), claimId: text(item.claimId, 100) }],
          nextAction: "Eine unabhängige Quelle suchen und die Aussage manuell bewerten."
        });
      }
    }
  }

  for (const experiment of experiments.slice(0, 100)) {
    if (["failed", "review_required"].includes(experiment.status)) {
      pushGap(gaps, {
        id: "gap-experiment-" + text(experiment.id, 100),
        kind: experiment.status === "failed" ? "failed_experiment" : "experiment_review",
        priority: experiment.status === "failed" ? 91 : 78,
        title: experiment.status === "failed" ? "Fehlgeschlagenes Experiment auswerten" : "Experiment benötigt Prüfung",
        question: "Welche Annahme, Messbedingung oder Datenquelle hat das Ergebnis beeinflusst?",
        rationale: text(experiment.title, 300) + (experiment.result?.summary ? ": " + text(experiment.result.summary, 300) : " hat keinen abschließend geprüften Ausgang."),
        relatedHypothesisId: text(experiment.hypothesis_id || experiment.hypothesisId, 100) || null,
        relatedExperimentId: text(experiment.id, 100),
        nextAction: "Fehlerursache dokumentieren und erst danach einen neuen Versuch vorschlagen."
      });
    }
  }

  const unique = [...new Map(gaps.map(gap => [gap.id, gap])).values()];
  unique.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return {
    generatedAt: new Date().toISOString(),
    mode: "read_only",
    total: unique.length,
    gaps: unique.slice(0, MAX_GAPS),
    safety: {
      researchStarted: false,
      experimentsExecuted: false,
      hypothesesChanged: false,
      selfModification: false
    }
  };
}
