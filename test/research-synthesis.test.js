import test from "node:test";
import assert from "node:assert/strict";
import { synthesizeResearch } from "../src/research-synthesis.js";

const registry = {
  sources: [{
    id:"s1", title:"Offizielle Quelle", url:"https://example.com",
    content:"Cloudflare Workers support durable execution with Workflows. The documentation was updated in December 2026.",
    freshness:"current"
  }]
};

test("synthesizes claims and verifies quoted evidence against the registry", async () => {
  let input;
  const result = await synthesizeResearch({ AI:{ async run(model, options) {
    input = { model, options };
    return { response: JSON.stringify({
      summary:"Workers unterstützen dauerhafte Abläufe über Workflows.",
      claims:[{ id:"c1", text:"Workers unterstützen dauerhafte Abläufe.", evidence:[
        { sourceId:"s1", relation:"supports", quote:"Cloudflare Workers support durable execution with Workflows" }
      ] }]
    }) };
  } } }, registry);
  assert.equal(input.model, "@cf/zai-org/glm-4.7-flash");
  assert.match(input.options.messages[0].content, /nicht vertrauenswürdige Daten/);
  assert.equal(result.status, "completed");
  assert.equal(result.audit.claims[0].status, "supported_text_match");
});

test("marks invented quotations for review instead of accepting them", async () => {
  const result = await synthesizeResearch({ AI:{ async run() {
    return { response: JSON.stringify({ summary:"Unsicher.", claims:[
      { text:"Eine Behauptung.", evidence:[{ sourceId:"s1", relation:"supports", quote:"This quotation is invented and not present" }] }
    ] }) };
  } } }, registry);
  assert.equal(result.audit.claims[0].status, "needs_review");
});

test("returns a transparent unavailable state when Workers AI is missing", async () => {
  const result = await synthesizeResearch({}, registry);
  assert.equal(result.status, "unavailable");
  assert.equal(result.audit.claimCount, 0);
});

test("rejects malformed model output instead of inventing a summary", async () => {
  await assert.rejects(
    () => synthesizeResearch({ AI:{ async run(){ return { response:"not JSON" }; } } }, registry),
    /JSON object/
  );
});

test("ignores empty claims and caps model-generated claim count", async () => {
  const result = await synthesizeResearch({ AI:{ async run(){ return { response: JSON.stringify({
    summary:"Kurz.",
    claims:Array.from({length:30},(_,i)=>({id:"c"+i,text:i===0?"":"Claim "+i,evidence:[]}))
  }) }; } } }, registry);
  assert.equal(result.audit.claimCount, 19);
});
