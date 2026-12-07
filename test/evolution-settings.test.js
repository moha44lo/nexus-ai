import test from "node:test";
import assert from "node:assert/strict";
import { defaultEvolutionSettings, normalizeEvolutionSettings, loadEvolutionControl, saveEvolutionSettings, recordEvolutionCycle } from "../src/evolution-settings.js";

test("defaults keep model calls and spending disabled until explicitly configured", () => {
  const settings = defaultEvolutionSettings();
  assert.equal(settings.mode, "always_awake");
  assert.equal(settings.heartbeatIntervalMinutes, 5);
  assert.equal(settings.maxModelCallsPerDay, 0);
  assert.equal(settings.monthlyBudgetChfCents, 0);
});

test("settings update only supplied fields and preserve the rest", () => {
  const current = defaultEvolutionSettings();
  const next = normalizeEvolutionSettings({
    heartbeatIntervalMinutes: 10,
    priorities: { memory: 95 }
  }, current);
  assert.equal(next.heartbeatIntervalMinutes, 10);
  assert.equal(next.deepReviewIntervalHours, 6);
  assert.equal(next.priorities.memory, 95);
  assert.equal(next.priorities.security, 100);
});

test("paused mode and explicit disabled state are persisted values", () => {
  const next = normalizeEvolutionSettings({ mode: "paused", enabled: false });
  assert.equal(next.mode, "paused");
  assert.equal(next.enabled, false);
});

test("unknown settings, invalid ranges and unknown priorities are rejected", () => {
  assert.throws(() => normalizeEvolutionSettings({ mode: "run_forever" }));
  assert.throws(() => normalizeEvolutionSettings({ heartbeatIntervalMinutes: 0 }));
  assert.throws(() => normalizeEvolutionSettings({ monthlyBudgetChfCents: 2001 }));
  assert.throws(() => normalizeEvolutionSettings({ priorities: { credentials: 100 } }));
  assert.throws(() => normalizeEvolutionSettings({ priorities: { memory: 101 } }));
});

function memoryDb() {
  const events = [];
  return {
    events,
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          if (sql.includes("COUNT(*) AS count")) {
            return { count: events.filter(e => e.kind === "evolution_deep_review_candidate" && e.created_at >= values[0]).length };
          }
          if (sql.includes("evolution_control.updated")) return events.filter(e => e.kind === "evolution_control.updated").sort((a,b) => b.created_at.localeCompare(a.created_at))[0] || null;
          if (sql.includes("evolution_heartbeat")) return events.filter(e => e.kind === "evolution_heartbeat").sort((a,b) => b.created_at.localeCompare(a.created_at))[0] || null;
          if (sql.includes("evolution_deep_review_candidate") && sql.includes("LIMIT 1")) return events.filter(e => e.kind === "evolution_deep_review_candidate" && (!sql.includes("created_at >=") || e.created_at >= values[0])).sort((a,b) => b.created_at.localeCompare(a.created_at))[0] || null;
          if (sql.includes("kind IN")) return events.filter(e => ["evolution_heartbeat","evolution_deep_review_candidate","evolution_budget_paused"].includes(e.kind)).sort((a,b) => b.created_at.localeCompare(a.created_at))[0] || null;
          if (sql.includes("evolution_budget_paused")) return events.find(e => e.kind === "evolution_budget_paused" && e.created_at >= values[0]) || null;
          return null;
        },
        async run() {
          if (sql.includes("VALUES (?, 'evolution_control.updated', ?, ?)")) {
            events.push({ id: values[0], kind: "evolution_control.updated", payload_json: values[1], created_at: values[2] });
          } else if (sql.includes("INSERT INTO cognitive_events")) {
            events.push({ id: values[0], kind: values[1], payload_json: values[2], created_at: values[3] });
          }
          return { success: true };
        }
      };
    }
  };
}

test("saved control settings survive reload through the existing event journal", async () => {
  const db = memoryDb();
  await saveEvolutionSettings(db, { mode: "paused", heartbeatIntervalMinutes: 15, priorities: { memory: 90 } });
  const loaded = await loadEvolutionControl(db);
  assert.equal(loaded.settings.mode, "paused");
  assert.equal(loaded.settings.heartbeatIntervalMinutes, 15);
  assert.equal(loaded.settings.priorities.memory, 90);
  assert.equal(loaded.settings.maxModelCallsPerDay, 0);
});

test("deep-review candidates persist and count against the UTC daily limit", async () => {
  const db = memoryDb();
  const cycle = { action: "deep_review_candidate", reason: "due", modelCallsAuthorized: false };
  await recordEvolutionCycle(db, cycle, { hasWork: true }, "2026-12-07T08:00:00.000Z");
  const loaded = await loadEvolutionControl(db, "2026-12-07T09:00:00.000Z");
  assert.equal(loaded.deepReviewsToday, 1);
  assert.equal(loaded.lastDeepReviewAt, "2026-12-07T08:00:00.000Z");
});

test("budget pause history is written at most once per UTC day", async () => {
  const db = memoryDb();
  const cycle = { action: "budget_paused", reason: "limit" };
  await recordEvolutionCycle(db, cycle, {}, "2026-12-07T08:00:00.000Z");
  await recordEvolutionCycle(db, cycle, {}, "2026-12-07T08:05:00.000Z");
  assert.equal(db.events.filter(e => e.kind === "evolution_budget_paused").length, 1);
});
