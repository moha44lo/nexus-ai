# NEXUS Hybrid Cognitive Core

This is an isolated foundation branch. It does not replace the current Worker entrypoint.

## Included

- `cognitive-engine.js`: provider-agnostic task orchestration.
- `../migrations/0001_nexus_memory.sql`: D1 schema for five memory classes, tasks, agent runs, skills, learning events and audit history.

## Adapter contract

The engine receives six adapters:

- `planner.createPlan({ goal, context, memories })` returns `{ steps: [...] }`.
- `planner.summarize({ goal, plan, results })` returns a user-facing summary.
- `executor.execute({ taskId, stepId, step, priorResults, context })` performs one bounded action.
- `verifier.verify({ taskId, stepId, step, execution })` returns `{ passed: boolean, ... }`.
- `memory.retrieve({ query, context })` and `memory.storeOutcome(...)` provide durable memory.
- `audit.record(...)` writes append-only audit events.
- `approvals.request(...) ` must return true only after an explicit user approval.

## Safety model

Actions with risk levels 0–2 can proceed under the host's normal permissions. Risk levels 3–4 require explicit approval. Unknown action types are rejected. A failed verification stops the plan. The engine never treats an unverified result as success.

## Integration sequence

1. Review this branch against the existing Worker and its actual bindings.
2. Implement D1, AI, Workflow, audit and approval adapters using the existing configuration.
3. Add unit tests for approval gates, invalid actions, failed verification and successful runs.
4. Wire the engine into the existing request handler without replacing authentication or existing routes.
5. Deploy to a preview environment and test before production promotion.

No credentials, tokens, or secrets belong in this repository.
