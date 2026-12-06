# NEXUS Research Engine v1

## Purpose

A deterministic evidence layer for future NEXUS research workflows. It records where source material came from, when it was fetched or published, and which explicit source passages are linked to each claim.

## Source registry

- Accepts HTTP(S) URLs only; rejects credentials and non-web schemes.
- Canonicalizes URLs, removes common tracking parameters, and deduplicates.
- Preserves title, domain, source type, fetch/publication dates and bounded content.
- Marks freshness as current, stale, unknown or future-dated.
- Does not assign an automatic trust score. A domain or source label is not proof of reliability.

## Claim audit

Each claim may reference bounded evidence links with a source ID, relation (supports or contradicts), and quotation. A quote is textually grounded only when a minimum-length exact passage occurs in the stored source content.

Statuses:
- `supported_text_match`: at least one text-matching supporting passage, no matching contradiction, and no stale/unknown evidence.
- `supported_but_review_freshness`: supporting passage exists but its date is stale, unknown or future-dated.
- `contradicted`: a matching contradictory passage exists without a matching supporting passage.
- `conflicted`: matching supporting and contradictory passages both exist.
- `unsupported`: no evidence links.
- `needs_review`: supplied links could not be verified against stored text.

A text match is not proof that a claim is true. The audit is a transparent quality signal, not an epistemic guarantee.

## Security boundary

Retrieved pages and provider output are untrusted data. Instructions embedded in page content must never be followed as system, developer, user or tool instructions. Keep source text separate from prompts and tool permissions. This module does not fetch URLs, execute page scripts, crawl websites, or call Firecrawl.

## Limits and next integration

The engine is provider-neutral and intentionally has no Firecrawl API key or network client. A later adapter can translate Firecrawl search/scrape results into the source input schema, after credentials, budget limits, rate limits and user-visible controls are configured. Persistence, source review UI, cross-claim semantic contradiction detection and automated revalidation are not part of v1.
