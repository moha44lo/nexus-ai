import test from "node:test";
import assert from "node:assert/strict";
import { defaultEvolutionSettings, normalizeEvolutionSettings } from "../src/evolution-settings.js";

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
