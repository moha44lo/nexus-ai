import test from "node:test";
import assert from "node:assert/strict";
import { planEvolutionCycle, summarizeEvolutionBacklog } from "../src/evolution-controller.js";

const now = "2026-12-07T12:00:00.000Z";

test("heartbeat runs when the five-minute interval elapsed without model calls", () => {
  const result = planEvolutionCycle({ now, lastHeartbeatAt: "2026-12-07T11:54:59.000Z" });
  assert.equal(result.action, "heartbeat");
  assert.equal(result.modelCallsAuthorized, false);
  assert.equal(result.changesAuthorized, false);
});

test("deep review is only proposed after its interval and never auto-executed", () => {
  const result = planEvolutionCycle({
    now, lastHeartbeatAt: now, lastDeepReviewAt: "2026-12-07T05:00:00.000Z",
    deepReviewsToday: 0, maxDeepReviewsPerDay: 2
  });
  assert.equal(result.action, "deep_review_candidate");
  assert.equal(result.modelCallsAuthorized, false);
  assert.equal(result.productionDeploymentAuthorized, false);
});

test("daily deep-review limit pauses expensive work but not heartbeat", () => {
  const result = planEvolutionCycle({
    now, lastHeartbeatAt: now, lastDeepReviewAt: "2026-12-07T05:00:00.000Z",
    deepReviewsToday: 2, maxDeepReviewsPerDay: 2
  });
  assert.equal(result.action, "budget_paused");
  assert.equal(result.deepBudgetAvailable, false);
});

test("pause mode disables the controller", () => {
  const result = planEvolutionCycle({ now, mode: "paused" });
  assert.equal(result.action, "disabled");
});

test("invalid timestamps and out-of-range limits are rejected", () => {
  assert.throws(() => planEvolutionCycle({ now: "not-a-date" }));
  assert.throws(() => planEvolutionCycle({ now, maxDeepReviewsPerDay: 100 }));
});

test("backlog summary reports pending work without inventing totals", () => {
  const result = summarizeEvolutionBacklog({ openHypotheses: 2, proposedExperiments: 1 });
  assert.equal(result.hasWork, true);
  assert.equal(result.pendingImprovements, 0);
  assert.throws(() => summarizeEvolutionBacklog({ openHypotheses: -1 }));
});
