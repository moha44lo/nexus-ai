# NEXUS Research Service v1

## Runtime flow

The authenticated `POST /api/research` endpoint calls `runFirecrawlResearch`:
1. Validate and bound the query and result count.
2. Search with Firecrawl API v2, requesting Markdown for up to five results.
3. Normalize and deduplicate source records through the Research Engine.
4. Audit only explicitly supplied claims (the route currently supplies none).
5. Persist the session, source records and audit snapshot to D1.
6. Return the source list and session identifier.

The authenticated `GET /api/research/:id` endpoint retrieves a previously stored snapshot.

## Important behavior

- The endpoint is protected by NEXUS session authentication.
- Missing `FIRECRAWL_API_KEY` returns a clear configuration error; no keyless requests are attempted.
- A session is persisted only after the Firecrawl search and normalization complete.
- The current version does not generate a prose synthesis or claim extraction. It returns source material for transparent review first.
- Firecrawl credits may be consumed by search and result-page scraping. The provider adapter limits results to five and requests cached content by default.
