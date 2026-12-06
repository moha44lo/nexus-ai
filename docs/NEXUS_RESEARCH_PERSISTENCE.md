# NEXUS Research Persistence v1

## D1 storage model

The research persistence layer stores bounded snapshots in four related tables:
- `research_sessions`: user task/query and snapshot counts.
- `research_sources`: canonical URL, provenance, dates, freshness and bounded extracted text.
- `research_claims`: explicit claims and their audit status.
- `research_claim_evidence`: links from a claim to a source, including support/contradiction relation and quoted passage.

Foreign keys cascade from session to source/claim and from source/claim to evidence. Session-scoped namespaced IDs prevent generated IDs from colliding across sessions.

## Runtime API

`persistResearchSnapshot(DB, { sessionId, query, registry, audit, now })` writes the snapshot using a single D1 batch. It only persists evidence references whose source IDs exist in the supplied registry.

`loadResearchSnapshot(DB, sessionId)` reconstructs the registry and claim audit, including provenance. It returns null when the session does not exist.

## Security and limits

- Requires the existing Cloudflare D1 binding named `DB`.
- Writes bounded source/claim counts and content lengths; the upstream Research Engine remains responsible for extraction and stronger limits.
- Retrieved content is stored as untrusted evidence data. No source text is executed or treated as instructions.
- Source trust remains `unrated`; persistence does not turn a citation into proof.
- This PR adds storage primitives and schema only. It does not yet expose public HTTP endpoints or invoke external research providers.
