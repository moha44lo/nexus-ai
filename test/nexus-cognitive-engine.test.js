import test from "node:test";
import assert from "node:assert/strict";
import { NexusCognitiveEngine } from "../nexus-core/cognitive-engine.js";

function makeEngine({ approved = true, verification = true, action = "research" } = {}) {
  const calls = { approval: 0, execute: 0, stored: 0, audit: 0 };
  const engine = new NexusCognitiveEngine({
    planner: {
      async createPlan() { return { steps: [{ id: "step-1", action, description: "Test step" }] }; },
      async summarize() { return "Test summary"; }
    },
    executor: { async execute() { calls.execute++; return { value: 42 }; } },
    verifier: { async verify() { return { passed: verification }; } },
    memory: {
      async retrieve() { return []; },
      async storeOutcome() { calls.stored++; }
    },
    audit: { async record() { calls.audit++; } },
    approvals: { async request() { calls.approval++; return approved; } }
  });
  return { engine, calls };
}

test("completes a low-risk step and stores its outcome", async () => {
  const { engine, calls } = makeEngine();
  const result = await engine.run({ goal: "test goal", taskId: "task-1" });
  assert.equal(result.status, "completed");
  assert.equal(result.results[0].status, "verified");
  assert.equal(calls.execute, 1);
  assert.equal(calls.stored, 1);
});

test("requires explicit approval for external changes", async () => {
  const { engine, calls } = makeEngine({ action: "external_change", approved: false });
  const result = await engine.run({ goal: "test goal", taskId: "task-2" });
  assert.equal(result.status, "incomplete");
  assert.equal(result.results[0].status, "blocked_pending_approval");
  assert.equal(calls.approval, 1);
  assert.equal(calls.execute, 0);
});

test("stops when verification fails", async () => {
  const { engine, calls } = makeEngine({ verification: false });
  const result = await engine.run({ goal: "test goal", taskId: "task-3" });
  assert.equal(result.status, "incomplete");
  assert.equal(result.results[0].status, "failed_verification");
  assert.equal(calls.stored, 1);
});

test("rejects unknown action types", async () => {
  const { engine, calls } = makeEngine({ action: "unrestricted_action" });
  await assert.rejects(
    engine.run({ goal: "test goal", taskId: "task-4" }),
    /Unsupported action type/
  );
  assert.equal(calls.execute, 0);
});
