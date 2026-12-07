const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  mode: "always_awake",
  heartbeatIntervalMinutes: 5,
  deepReviewIntervalHours: 6,
  maxDeepReviewsPerDay: 2,
  maxModelCallsPerDay: 0,
  monthlyBudgetChfCents: 0,
  priorities: Object.freeze({
    security: 100, reliability: 95, stability: 90, memory: 80,
    evolution: 75, features: 60, interface: 50, social: 40
  })
});
const PRIORITY_KEYS = Object.keys(DEFAULT_SETTINGS.priorities);

function boundedInteger(value, fallback, min, max, label) {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(label + " liegt ausserhalb des erlaubten Bereichs.");
  }
  return number;
}

export function defaultEvolutionSettings() {
  return {
    ...DEFAULT_SETTINGS,
    priorities: { ...DEFAULT_SETTINGS.priorities }
  };
}

export function normalizeEvolutionSettings(input = {}, current = defaultEvolutionSettings()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Evolution-Einstellungen müssen ein Objekt sein.");
  }
  const base = current || defaultEvolutionSettings();
  const mode = input.mode ?? base.mode;
  if (!["always_awake", "paused"].includes(mode)) throw new Error("Unbekannter Evolutionsmodus.");
  if (input.enabled !== undefined && typeof input.enabled !== "boolean") {
    throw new Error("enabled muss true oder false sein.");
  }
  const suppliedPriorities = input.priorities ?? {};
  if (!suppliedPriorities || typeof suppliedPriorities !== "object" || Array.isArray(suppliedPriorities)) {
    throw new Error("Prioritäten müssen ein Objekt sein.");
  }
  const priorities = { ...base.priorities };
  for (const [key, value] of Object.entries(suppliedPriorities)) {
    if (!PRIORITY_KEYS.includes(key)) throw new Error("Unbekannte Priorität: " + key);
    priorities[key] = boundedInteger(value, priorities[key], 0, 100, "Priorität " + key);
  }
  return {
    enabled: input.enabled ?? base.enabled,
    mode,
    heartbeatIntervalMinutes: boundedInteger(input.heartbeatIntervalMinutes, base.heartbeatIntervalMinutes, 1, 60, "Heartbeat-Intervall"),
    deepReviewIntervalHours: boundedInteger(input.deepReviewIntervalHours, base.deepReviewIntervalHours, 1, 168, "Intervall der Tiefenprüfung"),
    maxDeepReviewsPerDay: boundedInteger(input.maxDeepReviewsPerDay, base.maxDeepReviewsPerDay, 0, 24, "Tageslimit Tiefenprüfungen"),
    maxModelCallsPerDay: boundedInteger(input.maxModelCallsPerDay, base.maxModelCallsPerDay, 0, 100, "Tageslimit Modellaufrufe"),
    monthlyBudgetChfCents: boundedInteger(input.monthlyBudgetChfCents, base.monthlyBudgetChfCents, 0, 2000, "Monatsbudget in Rappen"),
    priorities
  };
}

function parsePayload(row) {
  try { return row?.payload_json ? JSON.parse(row.payload_json) : null; } catch { return null; }
}

export async function loadEvolutionControl(db, now = new Date().toISOString()) {
  if (!db) throw new Error("D1-Datenbank ist nicht verfügbar.");
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const [settingsRow, heartbeatRow, deepReviewRow, dailyCount, latestRow] = await Promise.all([
    db.prepare("SELECT payload_json, created_at FROM cognitive_events WHERE kind = 'evolution_control.updated' ORDER BY created_at DESC LIMIT 1").first(),
    db.prepare("SELECT created_at FROM cognitive_events WHERE kind = 'evolution_heartbeat' ORDER BY created_at DESC LIMIT 1").first(),
    db.prepare("SELECT created_at FROM cognitive_events WHERE kind = 'evolution_deep_review_candidate' ORDER BY created_at DESC LIMIT 1").first(),
    db.prepare("SELECT COUNT(*) AS count FROM cognitive_events WHERE kind = 'evolution_deep_review_candidate' AND created_at >= ?").bind(dayStart.toISOString()).first(),
    db.prepare("SELECT kind, payload_json, created_at FROM cognitive_events WHERE kind IN ('evolution_heartbeat', 'evolution_deep_review_candidate', 'evolution_budget_paused') ORDER BY created_at DESC LIMIT 1").first()
  ]);
  const stored = parsePayload(settingsRow);
  const settings = normalizeEvolutionSettings(stored?.settings || {});
  return {
    settings,
    lastHeartbeatAt: heartbeatRow?.created_at || null,
    lastDeepReviewAt: deepReviewRow?.created_at || null,
    deepReviewsToday: Number(dailyCount?.count || 0),
    latestCycle: latestRow ? { kind: latestRow.kind, createdAt: latestRow.created_at, payload: parsePayload(latestRow) } : null,
    settingsUpdatedAt: settingsRow?.created_at || null
  };
}

export async function saveEvolutionSettings(db, input) {
  const current = await loadEvolutionControl(db);
  const settings = normalizeEvolutionSettings(input, current.settings);
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO cognitive_events (id, kind, payload_json, created_at) VALUES (?, 'evolution_control.updated', ?, ?)")
    .bind(crypto.randomUUID(), JSON.stringify({
      settings,
      note: "Vom angemeldeten Nutzer gespeicherte Evolution-Steuerung."
    }), now).run();
  return { settings, settingsUpdatedAt: now };
}

export async function recordEvolutionCycle(db, cycle, backlog, now = new Date().toISOString()) {
  const kinds = {
    heartbeat: "evolution_heartbeat",
    deep_review_candidate: "evolution_deep_review_candidate",
    budget_paused: "evolution_budget_paused"
  };
  const kind = kinds[cycle.action];
  if (!kind) return null;
  if (cycle.action === "budget_paused") {
    const dayStart = new Date(now);
    dayStart.setUTCHours(0, 0, 0, 0);
    const existing = await db.prepare("SELECT id FROM cognitive_events WHERE kind = 'evolution_budget_paused' AND created_at >= ? LIMIT 1")
      .bind(dayStart.toISOString()).first();
    if (existing) return null;
  }
  const payload = {
    ...cycle,
    backlog,
    source: "cloudflare_cron",
    note: cycle.action === "deep_review_candidate"
      ? "Tiefenprüfung vorgeschlagen; keine Modellaufrufe oder Änderungen. Explizite Ausführungsfreigabe erforderlich."
      : cycle.action === "budget_paused"
        ? "Tageslimit erreicht; keine kostenintensive Arbeit gestartet."
        : "Leichter Statuscheck; keine Modellaufrufe, externen Aktionen oder Änderungen."
  };
  await db.prepare("INSERT INTO cognitive_events (id, kind, payload_json, created_at) VALUES (?, ?, ?, ?)")
    .bind(crypto.randomUUID(), kind, JSON.stringify(payload), now).run();
  return { kind, payload, createdAt: now };
}
