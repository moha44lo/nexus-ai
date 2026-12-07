const DEFAULTS = Object.freeze({
  heartbeatIntervalMinutes: 5,
  deepReviewIntervalHours: 6,
  maxDeepReviewsPerDay: 2
});

function timestamp(value, label) {
  if (value == null || value === "") return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(label + " ist kein gültiger Zeitstempel.");
  return parsed;
}
function boundedInteger(value, fallback, min, max, label) {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(label + " liegt ausserhalb des erlaubten Bereichs.");
  }
  return parsed;
}

/**
 * Plan one inexpensive evolution-controller tick.
 * This is a scheduler decision only: it never calls a model or applies changes.
 */
export function planEvolutionCycle(input = {}) {
  const now = timestamp(input.now ?? new Date().toISOString(), "Zeitpunkt");
  const lastHeartbeat = timestamp(input.lastHeartbeatAt, "Letzter Heartbeat");
  const lastDeepReview = timestamp(input.lastDeepReviewAt, "Letzte Tiefenprüfung");
  const heartbeatMinutes = boundedInteger(input.heartbeatIntervalMinutes, DEFAULTS.heartbeatIntervalMinutes, 1, 60, "Heartbeat-Intervall");
  const deepHours = boundedInteger(input.deepReviewIntervalHours, DEFAULTS.deepReviewIntervalHours, 1, 168, "Intervall der Tiefenprüfung");
  const maxDaily = boundedInteger(input.maxDeepReviewsPerDay, DEFAULTS.maxDeepReviewsPerDay, 0, 24, "Tageslimit");
  const dailyCount = boundedInteger(input.deepReviewsToday, 0, 0, 24, "Tagesverbrauch");
  const enabled = input.enabled !== false;
  const mode = ["always_awake", "paused"].includes(input.mode) ? input.mode : "always_awake";

  const heartbeatDue = lastHeartbeat === null || now - lastHeartbeat >= heartbeatMinutes * 60_000;
  const deepReviewDue = lastDeepReview === null || now - lastDeepReview >= deepHours * 3_600_000;
  const deepBudgetAvailable = dailyCount < maxDaily;

  let action = "idle";
  let reason = "Kein Evolution-Schritt ist fällig.";
  if (!enabled || mode === "paused") {
    action = "disabled";
    reason = "Evolution ist pausiert.";
  } else if (heartbeatDue) {
    action = "heartbeat";
    reason = "Leichter Statuscheck; keine Modellaufrufe.";
  } else if (deepReviewDue && !deepBudgetAvailable) {
    action = "budget_paused";
    reason = "Tageslimit für Tiefenprüfungen erreicht; bis zum nächsten UTC-Tag pausieren.";
  } else if (deepReviewDue) {
    action = "deep_review_candidate";
    reason = "Tiefenprüfung ist fällig, bleibt aber ein Vorschlag und benötigt eine explizite Ausführungsfreigabe.";
  }

  return {
    action, reason, mode, heartbeatDue, deepReviewDue,
    deepReviewsToday: dailyCount, maxDeepReviewsPerDay: maxDaily,
    deepBudgetAvailable,
    modelCallsAuthorized: false,
    changesAuthorized: false,
    productionDeploymentAuthorized: false,
    evaluatedAt: new Date(now).toISOString()
  };
}

/** Keep the controller's view of pending work small and descriptive. */
export function summarizeEvolutionBacklog(input = {}) {
  const count = key => {
    const value = Number(input[key] ?? 0);
    if (!Number.isInteger(value) || value < 0) throw new Error(key + " muss eine nichtnegative Ganzzahl sein.");
    return value;
  };
  return {
    openHypotheses: count("openHypotheses"),
    proposedExperiments: count("proposedExperiments"),
    pendingImprovements: count("pendingImprovements"),
    reviewRequiredExperiments: count("reviewRequiredExperiments"),
    hasWork: ["openHypotheses", "proposedExperiments", "pendingImprovements", "reviewRequiredExperiments"]
      .some(key => Number(input[key] ?? 0) > 0)
  };
}
