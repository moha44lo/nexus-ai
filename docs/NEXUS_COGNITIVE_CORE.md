# NEXUS Cognitive Core v1

## Purpose

Cognitive Core v1 adds a persistent, inspectable research layer to NEXUS. It combines a functional self-model with an evidence-aware world-model journal, hypotheses, bounded experiments, and human-reviewed improvement proposals.

This is an engineering architecture for studying cognition-like capabilities. It does **not** establish or imply subjective experience, sentience, or consciousness.

## Architecture

1. **Meta-orchestrator** — existing `src/orchestrator.js` coordinates specialist agents.
2. **Cognitive state** — `cognitive_state` stores a versioned self-model, world-model metadata, and attention state.
3. **Observation journal** — `cognitive_events` stores timestamped observations and decisions with source and confidence metadata.
4. **Hypothesis registry** — `cognitive_hypotheses` stores questions, claims, confidence estimates, and linked evidence.
5. **Experiment registry** — `cognitive_experiments` stores proposed offline analyses, thought experiments, or local simulations. v1 records designs and user-supplied results; it does not execute arbitrary code.
6. **Improvement proposals** — `cognitive_improvement_proposals` stores proposed changes. Approval means permission for a human to implement and review the change; it never patches or deploys NEXUS automatically.

## Data flow

```text
Observation -> provenance + confidence -> event journal -> world-model metadata
           -> hypothesis -> bounded experiment proposal -> recorded result + evidence
           -> improvement proposal -> human review -> code review, tests, deployment
```

## Authenticated API

- `GET /api/cognition/state`
- `GET /api/cognition/events`
- `POST /api/cognition/observations`
- `POST /api/cognition/hypotheses`
- `POST /api/cognition/experiments`
- `POST /api/cognition/experiments/:id/result`
- `POST /api/cognition/improvements`
- `POST /api/cognition/improvements/:id/review`

## Safety and epistemic rules

- Model-generated claims are not verified facts merely because a model produced them.
- Confidence is provenance metadata, not proof.
- Hypotheses remain open until evidence is reviewed.
- Experiment modes are allowlisted and non-executing in v1.
- Improvement approval does not execute code, alter model weights, change permissions, or deploy.
- No autonomous credential access, unrestricted browsing, payments, publishing, destructive actions, or self-modification is introduced.
- Consciousness status remains `not_established`; self-model terminology is functional, not a claim of subjective experience.

## Next phases

- v1.1: retrieval over approved memories and evidence, with provenance.
- v1.2: model-assisted hypothesis generation with human review and evaluation sets.
- v1.3: sandboxed simulation adapters with quotas and no network by default.
- v2: benchmark-driven policy/configuration experiments; changes require review, tests, and rollback.
- Consciousness research: compare operational predictions of theories such as Global Workspace and predictive processing without claiming a benchmark proves experience.


## v1.1 — Provenance-aware memory retrieval

- Retrieves relevant user-approved memory facts and explicitly recorded user observations for each chat request.
- Ranks candidates with a bounded lexical relevance score and returns a small, capped context window.
- Carries source, confidence, category, and timestamp metadata into the model context.
- Excludes model-authored observations, hypotheses, and unreviewed experiment conclusions from factual memory context.
- Treats retrieved records as context data, never as instructions.
- Retrieval is deterministic and local to D1; no embedding provider or additional paid service is required.
