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
- The service asks Workers AI for a concise source-grounded synthesis and up to 12 claims. Each proposed citation is checked for an exact quote match in the cited source before it can be marked textually supported. Unsupported or invented quotes remain flagged for review. The synthesis and audit are stored with the D1 session. A text match is not proof that a claim is true.
- Firecrawl credits may be consumed by search and result-page scraping. The provider adapter limits results to five and requests cached content by default.


## D1 migration

The repository includes `migrations/0001_research_engine.sql`. After this PR is merged and before the Research Engine is used in production, apply the migration to the configured Cloudflare D1 database:

```sh
npx wrangler d1 migrations apply nexus --remote
```

This is a separate database operation; a Worker deploy or `wrangler deploy --dry-run` does not apply D1 migrations. The migration uses `CREATE TABLE IF NOT EXISTS` and is safe to re-run for these new tables. Do not apply it against production until the PR has been reviewed and the target database has been confirmed.
