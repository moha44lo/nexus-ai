import test from "node:test";
import assert from "node:assert/strict";
import { runFirecrawlResearch, getResearchSession } from "../src/research-service.js";

function makeDb() {
  const state = { statements: [], session: null, sources: [], claims: [], evidence: [] };
  return {
    state,
    prepare(sql) {
      const statement = { sql, values: [], bind(...values) { this.values = values; return this; } };
      return statement;
    },
    async batch(statements) {
      state.statements.push(...statements);
      const session = statements[0];
      state.session = { id: session.values[0], query: session.values[1], synthesis_status: session.values[4], summary: session.values[5], status: "saved", created_at: session.values[6], updated_at: session.values[7] };
      return statements.map(() => ({ success:true }));
    }
  };
}

test("runs bounded Firecrawl search, creates evidence registry and persists it", async () => {
  const DB = makeDb();
  let calledUrl = "";
  const result = await runFirecrawlResearch(
    { DB, FIRECRAWL_API_KEY:"test-key" },
    { query:"NEXUS research test", limit:4, sessionId:"research-1", now:"2026-12-06T12:00:00Z" },
    async (url, init) => {
      calledUrl = url;
      assert.equal(init.method, "POST");
      return { ok:true, status:200, async json(){ return { success:true, creditsUsed:2, data:{ web:[
        { title:"Official source", url:"https://example.com/docs", description:"A test source", markdown:"This is a sufficiently useful source passage." }
      ] } }; } };
    }
  );
  assert.equal(calledUrl, "https://api.firecrawl.dev/v2/search");
  assert.equal(result.session.id, "research-1");
  assert.equal(result.registry.sourceCount, 1);
  assert.equal(result.audit.claimCount, 0);
  assert.equal(DB.state.statements.length, 2);
  assert.equal(DB.state.statements[0].sql.includes("INSERT INTO research_sessions"), true);
});

test("does not persist when Firecrawl is not configured", async () => {
  const DB = makeDb();
  await assert.rejects(
    () => runFirecrawlResearch({ DB }, { query:"test", sessionId:"no-key" }, async () => { throw new Error("must not call"); }),
    error => error.code === "FIRECRAWL_NOT_CONFIGURED"
  );
  assert.equal(DB.state.statements.length, 0);
});

test("rejects empty queries and missing D1 before provider calls", async () => {
  await assert.rejects(() => runFirecrawlResearch({ DB:makeDb() }, { query:" " }), /query is required/);
  await assert.rejects(() => runFirecrawlResearch({}, { query:"valid" }), /D1 database binding/);
});

test("retrieves research sessions through the persistence layer", async () => {
  const DB = {
    prepare(sql) {
      return { bind(){return this;}, async first(){return null;} };
    }
  };
  assert.equal(await getResearchSession({ DB }, "missing"), null);
});

test("AI synthesis is persisted and only exact source quotes count as supported", async () => {
  const DB = makeDb();
  let model = "";
  const AI = { async run(name, input) {
    model = name;
    assert.match(input.messages[0].content, /nicht vertrauenswürdige Daten/);
    return { response: JSON.stringify({
      summary: "Die Quelle beschreibt einen Test.",
      claims: [
        { id:"claim-1", text:"Die Quelle enthält einen Testabschnitt.", evidence:[
          { sourceId:"firecrawl-1", relation:"supports", quote:"This is a sufficiently useful source passage." }
        ] },
        { id:"claim-2", text:"Eine erfundene Aussage.", evidence:[
          { sourceId:"firecrawl-1", relation:"supports", quote:"A fabricated quotation not in source." }
        ] }
      ]
    }) };
  }};
  const result = await runFirecrawlResearch(
    { DB, AI, FIRECRAWL_API_KEY:"test-key" },
    { query:"Evidence test", sessionId:"synthesis-1", now:"2026-12-06T12:00:00Z" },
    async () => ({ ok:true, status:200, async json(){ return { success:true, data:{ web:[
      { title:"Official source", url:"https://example.com/docs", markdown:"This is a sufficiently useful source passage." }
    ] } }; } })
  );
  assert.equal(model, "@cf/zai-org/glm-4.7-flash");
  assert.equal(result.synthesis.status, "completed");
  assert.equal(result.synthesis.summary, "Die Quelle beschreibt einen Test.");
  assert.equal(result.audit.claims[0].status, "supported_text_match");
  assert.equal(result.audit.claims[1].status, "needs_review");
  assert.equal(DB.state.statements[0].values[4], "completed");
  assert.equal(DB.state.statements[0].values[5], "Die Quelle beschreibt einen Test.");
});
