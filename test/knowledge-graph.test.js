import test from "node:test";
import assert from "node:assert/strict";
import { createKnowledgeEntity, createKnowledgeRelation, reviewKnowledgeRelation, listKnowledgeEntities, getKnowledgeGraph } from "../src/knowledge-graph.js";

function fakeD1() {
  const entities = new Map(), relations = new Map();
  const db = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          const v = this.values;
          if (sql.includes("FROM knowledge_entities WHERE entity_type")) return [...entities.values()].find(x => x.entityType === v[0] && x.canonicalKey === v[1]) || null;
          if (sql.includes("FROM knowledge_entities WHERE id")) return entities.get(v[0]) || null;
          if (sql.includes("FROM knowledge_relations WHERE from_entity_id")) return [...relations.values()].find(x => x.fromEntityId === v[0] && x.predicate === v[1] && x.toEntityId === v[2]) || null;
          if (sql.includes("FROM knowledge_relations WHERE id")) return relations.get(v[0]) || null;
          return null;
        },
        async all() {
          if (sql.includes("FROM knowledge_entities ORDER BY")) return { results: [...entities.values()].slice(0, this.values[0]) };
          if (sql.includes("FROM knowledge_relations r")) {
            const [idA,idB,limit] = this.values.length === 3 ? this.values : [null,null,this.values[0]];
            const rows = [...relations.values()].filter(r => r.status === "accepted" && (!idA || r.fromEntityId === idA || r.toEntityId === idB)).slice(0,limit);
            return { results: rows.map(r => ({...r, fromLabel:entities.get(r.fromEntityId).label, fromType:entities.get(r.fromEntityId).entityType, toLabel:entities.get(r.toEntityId).label, toType:entities.get(r.toEntityId).entityType})) };
          }
          return { results: [] };
        },
        async run() {
          const v=this.values;
          if (sql.startsWith("INSERT INTO knowledge_entities")) entities.set(v[0], {id:v[0],entityType:v[1],canonicalKey:v[2],label:v[3],description:v[4],createdAt:v[5],updatedAt:v[6]});
          if (sql.startsWith("INSERT INTO knowledge_relations")) {
            const prior=[...relations.values()].find(r=>r.fromEntityId===v[1]&&r.predicate===v[2]&&r.toEntityId===v[3]);
            relations.set(prior?.id||v[0], {id:prior?.id||v[0],fromEntityId:v[1],predicate:v[2],toEntityId:v[3],confidence:v[4],status:prior?.status||"proposed",evidenceJson:v[5],createdAt:prior?.createdAt||v[6],updatedAt:v[7]});
          }
          if (sql.startsWith("UPDATE knowledge_relations")) {
            const row=relations.get(v[2]); if(row){row.status=v[0];row.updatedAt=v[1];}
            return {meta:{changes:row?1:0}};
          }
          return {meta:{changes:1}};
        }
      };
    }
  };
  return {db,entities,relations};
}

test("deduplicates entities by normalized type and canonical name", async () => {
  const {db,entities}=fakeD1();
  const a=await createKnowledgeEntity(db,{entityType:"concept",label:"Artificial Intelligence"});
  const b=await createKnowledgeEntity(db,{entityType:"concept",label:"  artificial   intelligence "});
  assert.equal(a.id,b.id);
  assert.equal(entities.size,1);
});

test("relations are proposed until explicitly accepted; graph returns accepted edges only", async () => {
  const {db}=fakeD1();
  const a=await createKnowledgeEntity(db,{entityType:"technology",label:"NEXUS"});
  const b=await createKnowledgeEntity(db,{entityType:"concept",label:"Long-term memory"});
  const edge=await createKnowledgeRelation(db,{fromEntityId:a.id,toEntityId:b.id,predicate:"uses",confidence:0.8,evidence:[{url:"https://example.com",quote:"NEXUS uses long-term memory"}]});
  assert.equal(edge.status,"proposed");
  assert.equal((await getKnowledgeGraph(db)).edgeCount,0);
  await reviewKnowledgeRelation(db,edge.id,"accepted");
  const graph=await getKnowledgeGraph(db,a.id);
  assert.equal(graph.edgeCount,1);
  assert.equal(graph.nodeCount,2);
});

test("rejects self loops, invalid predicates and missing entities", async () => {
  const {db}=fakeD1();
  const a=await createKnowledgeEntity(db,{entityType:"concept",label:"Memory"});
  await assert.rejects(()=>createKnowledgeRelation(db,{fromEntityId:a.id,toEntityId:a.id,predicate:"relates_to"}),/different entity/);
  await assert.rejects(()=>createKnowledgeRelation(db,{fromEntityId:a.id,toEntityId:"missing",predicate:"relates_to"}),/must exist/);
  await assert.rejects(()=>createKnowledgeRelation(db,{fromEntityId:a.id,toEntityId:"other",predicate:"bad predicate"}),/predicate/);
});

test("lists entities with a bounded limit", async () => {
  const {db}=fakeD1();
  await createKnowledgeEntity(db,{entityType:"concept",label:"Memory"});
  const result=await listKnowledgeEntities(db,500);
  assert.equal(result.length,1);
});
