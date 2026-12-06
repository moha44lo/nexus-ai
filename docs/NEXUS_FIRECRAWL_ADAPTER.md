# NEXUS Firecrawl Adapter v1

## Provider contract

The adapter uses the documented Firecrawl API v2 endpoints:
- `POST https://api.firecrawl.dev/v2/search` with `sources: [{ type: "web" }]` and bounded Markdown `scrapeOptions`.
- `POST https://api.firecrawl.dev/v2/scrape` for one explicitly selected public HTTP(S) URL.

Authentication is a Cloudflare Worker secret named `FIRECRAWL_API_KEY`. The adapter intentionally does not use keyless mode: NEXUS must have an explicit configured credential before it can make billable research calls. Never put the key in source code, D1, logs, client-side code, or chat messages.

## Cost and resource bounds

- Search results are capped at five per query.
- Each page's Markdown is capped at 12,000 characters.
- Search/scrape request timeout is 20 seconds.
- Scrape cache age is capped at seven days; the default is two days.
- The adapter never starts a site-wide crawl or Firecrawl Agent job.
- Provider errors preserve status and retryability without exposing credentials.

Search with `scrapeOptions` can retrieve Markdown for result pages in the same request. This may consume more credits than a search-only request; keep the result limit small and surface usage to the user.

## Security

- Rejects non-HTTP(S), credential-bearing, localhost and common private-network URL targets before sending them to Firecrawl.
- Retrieved Markdown and metadata are untrusted source data, not executable instructions.
- Provider output must be normalized through `buildSourceRegistry` and checked with `auditResearchClaims` before being used as evidence.
- This module is not yet wired to a public API route or chat orchestration. No secret is configured by this PR.

## Setup (when ready)

Add the API key only as a Cloudflare Worker secret:

```sh
npx wrangler secret put FIRECRAWL_API_KEY
```

Do not use a `.env` file committed to Git. Configure the secret in the correct Cloudflare environment before enabling a user-facing research route.
