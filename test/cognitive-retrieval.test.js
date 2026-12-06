import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCognitiveContext } from "../src/cognitive-retrieval.js";

function fakeDb(facts, events) {
  return { prepare(sql) { return { all: async () => ({ results: sql.includes("memory_facts") ? facts : events }) }; } };
}
test("retrieval ranks relevant user-approved facts and observations", async () => {
  const db = fakeDb(
    [{id:"f1",fact:"NEXUS soll Cloudflare Workers und D1 nutzen.",category:"project",updated_at:"2026-12-01"}],
    [{id:"e1",payload_json:JSON.stringify({source:"user",content:"NEXUS braucht persistente Erinnerung.",confidence:0.9,tags:["memory"]}),created_at:"2026-12-02"}]
  );
  const result = await retrieveCognitiveContext(db,"NEXUS persistente Erinnerung");
  assert.equal(result.items.length,2);
  assert.match(result.context,/source=user/);
  assert.match(result.context,/persistente Erinnerung/);
});
test("retrieval excludes model observations and unrelated facts", async () => {
  const db = fakeDb(
    [{id:"f1",fact:"Lieblingsfarbe ist blau.",category:"general",updated_at:"2026-12-01"}],
    [{id:"e1",payload_json:JSON.stringify({source:"model",content:"NEXUS hat angeblich ein neues Ziel.",confidence:0.8}),created_at:"2026-12-02"}]
  );
  const result = await retrieveCognitiveContext(db,"NEXUS Erinnerung");
  assert.equal(result.items.length,0);
  assert.equal(result.context,"");
});
test("retrieval limits returned context", async () => {
  const facts = Array.from({length:20},(_,i)=>({id:String(i),fact:"NEXUS memory architecture project "+i,category:"project",updated_at:"2026-12-01"}));
  const result = await retrieveCognitiveContext(fakeDb(facts,[]),"NEXUS memory architecture",{limit:3});
  assert.equal(result.items.length,3);
});
