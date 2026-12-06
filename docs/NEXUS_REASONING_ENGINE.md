# NEXUS Reasoning Engine v1

## Purpose

The Reasoning Engine turns each incoming task into a compact, inspectable task frame before the agent swarm runs. It does not expose hidden chain-of-thought or claim consciousness.

## Task frame

- Task type: build, research, decision, or general.
- Objectives: bounded excerpts from the user's request.
- Constraints: lightweight detection of budget, time, format, and platform requirements.
- Risk flags: financial, account changes, external communication, destructive actions, and security-sensitive requests.
- Ambiguity: a conservative signal that the request may need clarification.
- Verification checklist: goal alignment, evidence quality, contradictions, completeness, and task-specific checks.

## Integration

The orchestrator includes the serialized task frame in the shared context given to specialist agents. The final response metadata includes the frame and a deterministic outcome assessment. The assessment is advisory metadata; it does not grant permission to execute external actions. Existing approval and browser safety gates remain authoritative.

## Limits

This is structured task analysis, not a claim that the system has subjective experience or reveals its private reasoning. Pattern-based constraint and risk detection is intentionally simple and must be improved with test cases as real usage exposes false positives and false negatives.
