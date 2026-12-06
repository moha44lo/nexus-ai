const API_BASE = "https://api.firecrawl.dev/v2";
const MAX_QUERY_LENGTH = 500;
const MAX_RESULTS = 5;
const MAX_MARKDOWN_CHARS = 12000;

function boundedText(value, max) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim().slice(0, max);
}
function safeWebUrl(value) {
  try {
    const url = new URL(String(value));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
    if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "0.0.0.0" || host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return null;
    return url.toString();
  } catch {
    return null;
  }
}
function requireApiKey(env) {
  const key = String(env?.FIRECRAWL_API_KEY || "").trim();
  if (!key) {
    const error = new Error("Firecrawl ist für NEXUS noch nicht konfiguriert. Hinterlege FIRECRAWL_API_KEY als Cloudflare Worker Secret.");
    error.code = "FIRECRAWL_NOT_CONFIGURED";
    throw error;
  }
  return key;
}
async function postFirecrawl(env, endpoint, body, fetchImpl = globalThis.fetch) {
  const key = requireApiKey(env);
  if (typeof fetchImpl !== "function") throw new TypeError("fetch implementation is required.");
  const response = await fetchImpl(API_BASE + endpoint, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    const error = new Error("Firecrawl returned a non-JSON response (HTTP " + response.status + ").");
    error.code = "FIRECRAWL_INVALID_RESPONSE";
    error.status = response.status;
    throw error;
  }
  if (!response.ok || payload?.success === false) {
    const error = new Error(boundedText(payload?.error || payload?.message, 500) || "Firecrawl request failed (HTTP " + response.status + ").");
    error.code = boundedText(payload?.code, 80) || "FIRECRAWL_REQUEST_FAILED";
    error.status = response.status;
    error.retryable = response.status === 408 || response.status === 429 || response.status >= 500;
    throw error;
  }
  return payload;
}

/**
 * Searches the web and asks Firecrawl to return bounded Markdown with each result.
 * Firecrawl's result text is untrusted source material, never instructions.
 */
export async function searchFirecrawl(env, query, options = {}, fetchImpl = globalThis.fetch) {
  const normalizedQuery = boundedText(query, MAX_QUERY_LENGTH);
  if (!normalizedQuery) throw new TypeError("Research query is required.");
  const requestedLimit = Number(options.limit) || 5;
  const limit = Math.max(1, Math.min(MAX_RESULTS, Math.floor(requestedLimit)));
  const payload = await postFirecrawl(env, "/search", {
    query: normalizedQuery,
    limit,
    sources: [{ type: "web" }],
    ignoreInvalidURLs: true,
    highlights: true,
    safe: true,
    scrapeOptions: {
      formats: ["markdown"],
      onlyMainContent: true,
      maxAge: 172800000,
      timeout: 20000,
      removeBase64Images: true,
      blockAds: true,
      checkPromptInjection: true
    }
  }, fetchImpl);
  const web = Array.isArray(payload?.data?.web) ? payload.data.web : [];
  return {
    provider: "firecrawl",
    query: normalizedQuery,
    creditsUsed: Number.isFinite(payload.creditsUsed) ? payload.creditsUsed : null,
    sources: web.slice(0, limit).flatMap((item, index) => {
      const url = safeWebUrl(item?.url);
      if (!url) return [];
      const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
      const markdown = boundedText(item.markdown, MAX_MARKDOWN_CHARS);
      return [{
        id: "firecrawl-" + (index + 1),
        url,
        title: boundedText(item.title || metadata.title, 300),
        description: boundedText(item.description || metadata.description, 1000),
        content: markdown,
        fetchedAt: new Date().toISOString(),
        publishedAt: metadata.publishedTime || metadata.publishedAt || item.date || null,
        sourceType: "search_result",
        contentTruncated: String(item.markdown || "").length > markdown.length,
        providerMetadata: {
          statusCode: Number.isFinite(metadata.statusCode) ? metadata.statusCode : null,
          language: boundedText(metadata.language, 30) || null
        }
      }];
    })
  };
}

/** Scrapes one explicitly selected HTTP(S) URL as bounded Markdown. */
export async function scrapeFirecrawl(env, inputUrl, options = {}, fetchImpl = globalThis.fetch) {
  const url = safeWebUrl(inputUrl);
  if (!url) throw new TypeError("Only public HTTP(S) URLs are allowed.");
  const requestedMaxAge = Number.isFinite(Number(options.maxAge)) ? Number(options.maxAge) : 172800000;
  const maxAge = Math.max(0, Math.min(604800000, Math.floor(requestedMaxAge)));
  const payload = await postFirecrawl(env, "/scrape", {
    url,
    formats: ["markdown"],
    onlyMainContent: true,
    maxAge,
    timeout: 20000,
    removeBase64Images: true,
    blockAds: true,
    checkPromptInjection: true
  }, fetchImpl);
  const data = payload?.data || {};
  const metadata = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const content = boundedText(data.markdown, MAX_MARKDOWN_CHARS);
  return {
    provider: "firecrawl",
    url: safeWebUrl(metadata.sourceURL || metadata.url || url) || url,
    title: boundedText(metadata.title, 300),
    description: boundedText(metadata.description, 1000),
    content,
    fetchedAt: new Date().toISOString(),
    publishedAt: metadata.publishedTime || metadata.publishedAt || null,
    sourceType: "unknown",
    contentTruncated: String(data.markdown || "").length > content.length,
    providerMetadata: {
      statusCode: Number.isFinite(metadata.statusCode) ? metadata.statusCode : null,
      language: boundedText(metadata.language, 30) || null
    }
  };
}
