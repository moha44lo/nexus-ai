import test from "node:test";
import assert from "node:assert/strict";
import { invokeRoutedModel } from "../src/model-router.js";

test("routes builder work to Anthropic when configured", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ content: [{ type: "text", text: "Claude result" }] }), { status: 200 });
  };
  const result = await invokeRoutedModel({
    ANTHROPIC_API_KEY: "test-key",
    NEXUS_ANTHROPIC_MODEL: "claude-test",
    AI: { run: async () => { throw new Error("Workers AI should not be used"); } }
  }, "fallback-model", [{ role: "user", content: "Build this" }], 100, "builder");
  assert.equal(result.provider, "anthropic");
  assert.equal(result.text, "Claude result");
  assert.equal(request.url, "https://api.anthropic.com/v1/messages");
  assert.equal(request.options.headers["x-api-key"], "test-key");
});

test("routes quality work to OpenAI when configured", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ choices: [{ message: { content: "OpenAI result" } }] }), { status: 200 });
  };
  const result = await invokeRoutedModel({
    OPENAI_API_KEY: "test-key",
    NEXUS_OPENAI_MODEL: "gpt-test",
    AI: { run: async () => { throw new Error("Workers AI should not be used"); } }
  }, "fallback-model", [{ role: "user", content: "Review this" }], 100, "quality");
  assert.equal(result.provider, "openai");
  assert.equal(result.text, "OpenAI result");
  assert.equal(request.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(request.options.headers.authorization, "Bearer test-key");
});

test("keeps Workers AI as fallback when no external provider is configured", async () => {
  const result = await invokeRoutedModel({
    AI: { run: async model => ({ response: "Workers AI result", model }) }
  }, "fallback-model", [{ role: "user", content: "Hello" }], 100, "builder");
  assert.equal(result.provider, "workers-ai");
  assert.equal(result.model, "fallback-model");
  assert.equal(result.text, "Workers AI result");
});
