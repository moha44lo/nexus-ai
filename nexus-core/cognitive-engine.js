/**
 * NEXUS Cognitive Engine — provider-agnostic orchestration foundation.
 *
 * This module intentionally has no Cloudflare-specific imports. Inject adapters
 * for the existing Worker, AI binding, D1, R2, and Workflow runtime.
 */

const ACTION_POLICY = Object.freeze({
  analyze: 0,
  research: 1,
  read: 1,
  create_draft: 2,
  write_file: 2,
  external_change: 3,
  payment: 4,
  delete: 4,
  credential_change: 4,
});

export class NexusCognitiveEngine {
  constructor({ planner, executor, verifier, memory, audit, approvals }) {
    if (!planner || !executor || !verifier || !memory || !audit || !approvals) {
      throw new Error("NEXUS engine requires planner, executor, verifier, memory, audit and approvals adapters.");
    }
    Object.assign(this, { planner, executor, verifier, memory, audit, approvals });
  }

  async run({ goal, context = {}, taskId = crypto.randomUUID() }) {
    if (typeof goal !== "string" || !goal.trim()) {
      throw new Error("A non-empty goal is required.");
    }

    await this.audit.record({ taskId, event: "task.started", data: { goal } });

    const memories = await this.memory.retrieve({ query: goal, context });
    const plan = await this.planner.createPlan({ goal, context, memories });

    if (!Array.isArray(plan?.steps) || plan.steps.length === 0) {
      throw new Error("Planner returned an empty or invalid plan.");
    }

    const results = [];
    for (const [index, step] of plan.steps.entries()) {
      const action = step.action || "analyze";
      const risk = ACTION_POLICY[action];

      if (risk === undefined) {
        throw new Error(`Unsupported action type: ${action}`);
      }

      const stepId = step.id || `${taskId}-${index + 1}`;
      await this.audit.record({
        taskId,
        event: "step.proposed",
        data: { stepId, action, risk, description: step.description }
      });

      if (risk >= 3) {
        const approved = await this.approvals.request({
          taskId, stepId, action, risk, description: step.description
        });
        if (!approved) {
          results.push({ stepId, status: "blocked_pending_approval" });
          await this.audit.record({ taskId, event: "step.blocked", data: { stepId, reason: "approval_required" } });
          break;
        }
      }

      const execution = await this.executor.execute({
        taskId, stepId, step, priorResults: results, context
      });

      const verification = await this.verifier.verify({
        taskId, stepId, step, execution
      });

      const result = {
        stepId,
        status: verification?.passed ? "verified" : "failed_verification",
        execution,
        verification
      };
      results.push(result);

      await this.audit.record({
        taskId,
        event: "step.completed",
        data: { stepId, status: result.status, verification }
      });

      if (!verification?.passed) break;
    }

    const summary = await this.planner.summarize({ goal, plan, results });
    await this.memory.storeOutcome({ taskId, goal, plan, results, summary });
    await this.audit.record({ taskId, event: "task.finished", data: { summary } });

    return { taskId, status: results.every(r => r.status === "verified") ? "completed" : "incomplete", plan, results, summary };
  }
}

export { ACTION_POLICY };
