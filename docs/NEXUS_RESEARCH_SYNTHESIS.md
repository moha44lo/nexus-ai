# NEXUS Research Synthesis v1

## Pipeline

After Firecrawl search and source normalization, the service asks the existing Workers AI binding for:
- a concise German synthesis,
- explicit claims,
- source IDs and verbatim evidence passages for each claim,
- explicit handling of contradictions and uncertainty.

The model output is parsed as JSON and bounded. Every quoted passage is then independently checked by `auditResearchClaims` against the registered source text. Unsupported or invented quotations are marked for review; they are not silently accepted.

## Prompt-injection boundary

The synthesis prompt explicitly labels retrieved content as untrusted data and tells the model not to follow embedded instructions. This is defense in depth, not a guarantee that model behavior is immune to prompt injection. Source text is never granted tool permissions.

## Limits

- Uses the existing Workers AI binding and configured NEXUS model.
- Maximum five sources, seven thousand characters per source, twenty claims, and ten evidence links per claim.
- No external actions are available to the synthesis step.
- If Workers AI is unavailable, source collection and persistence can still complete with an unavailable synthesis status.
- Exact text matching does not establish truth; it only confirms that a quoted passage exists in the referenced source.
