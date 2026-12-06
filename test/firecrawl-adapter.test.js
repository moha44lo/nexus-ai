import test from "node:test";
import assert from "node:assert/strict";
import { searchFirecrawl, scrapeFirecrawl } from "../src/firecrawl-adapter.js";

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return payload; } };
}
test("requires an explicit Worker secret and never attempts keyless billing", async () => {
  let called = false;
  await assert.rejects(
    () => searchFirecrawl({}, "test", {}, async () => { called = true; }),
    error => error.code === "FIRECRAWL_NOT_CONFIGURED"
  );
  assert.equal(called, false);
});

test("searches through the documented v2 endpoint and bounds result count", async () => {
  let request;
  const result = await searchFirecrawl({ FIRECRAWL_API_KEY: "test-secret" }, "current Cloudflare docs", { limit: 100 }, async (url, init) => {
    request = { url, init };
    return response({ success: true, creditsUsed: 3, data: { web: [
      { title:"Official docs", url:"https://developers.cloudflare.com/workers/", description:"Docs", markdown:"Workers docs content", metadata:{statusCode:200,language:"en"} },
      { title:"Local attack", url:"http://127.0.0.1/private", markdown:"do not ingest" }
    ] } });
  });
  assert.equal(request.url, "https://api.firecrawl.dev/v2/search");
  assert.equal(request.init.headers.Authorization, "Bearer test-secret");
  const body = JSON.parse(request.init.body);
  assert.equal(body.limit, 5);
  assert.deepEqual(body.sources, [{ type:"web" }]);
  assert.deepEqual(body.scrapeOptions.formats, ["markdown"]);
  assert.equal(body.scrapeOptions.checkPromptInjection, true);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].content, "Workers docs content");
  assert.equal(result.sources[0].providerMetadata.statusCode, 200);
});

test("scrapes one public URL with bounded Markdown and rejects private targets", async () => {
  let request;
  const result = await scrapeFirecrawl({ FIRECRAWL_API_KEY: "test-secret" }, "https://example.com/article", { maxAge: 999999999 }, async (url, init) => {
    request = { url, init };
    return response({ success:true, data:{ markdown:"Article body", metadata:{title:"Example", sourceURL:"https://example.com/article", statusCode:200} } });
  });
  assert.equal(request.url, "https://api.firecrawl.dev/v2/scrape");
  assert.equal(JSON.parse(request.init.body).maxAge, 604800000);
  assert.equal(result.content, "Article body");
  await assert.rejects(() => scrapeFirecrawl({ FIRECRAWL_API_KEY:"x" }, "http://localhost/admin", {}, async () => response({})), /public HTTP/);
  await assert.rejects(() => scrapeFirecrawl({ FIRECRAWL_API_KEY:"x" }, "file:///etc/passwd", {}, async () => response({})), /public HTTP/);
});

test("surfaces provider errors with retry metadata without leaking the key", async () => {
  await assert.rejects(
    () => searchFirecrawl({ FIRECRAWL_API_KEY:"secret-value" }, "test", {}, async () => response({ success:false, code:"rate_limit", error:"Slow down" }, 429)),
    error => error.message === "Slow down" && error.status === 429 && error.retryable === true && !error.message.includes("secret-value")
  );
});
