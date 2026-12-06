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
      state.session = { id: session.values[0], query: session.values[1], status: "saved", created_at: session.values[4], updated_at: session.values[5] };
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
