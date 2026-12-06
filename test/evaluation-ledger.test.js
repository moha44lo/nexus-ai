import test from "node:test";
import assert from "node:assert/strict";
import { recordEvaluationReview, listEvaluationReviews } from "../src/evaluation-ledger.js";

function fakeDb() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async run() {
          rows.push({
            id: values[0], hypothesis_id: values[1], decision: values[2],
            recommendation: values[3], rationale: values[4], note: values[5],
            evaluation_json: values[6], reviewer: values[7], created_at: values[8]
          });
          return { meta: { changes: 1 } };
        },
        async all() {
          return { results: rows.slice().reverse().slice(0, values[0]) };
        }
      };
    }
  };
}

test("records a human decision with an immutable evaluation snapshot", async () => {
  const db = fakeDb();
  const evaluation = { hypothesisId: "h1", recommendation: "needs_more_evidence", rationale: "Only one unit." };
  const result = await recordEvaluationReview(db, { hypothesisId: "h1", decision: "defer", note: "Wait for another source.", evaluation });
  assert.equal(result.decision, "defer");
  assert.equal(result.recommendation, "needs_more_evidence");
  assert.deepEqual(JSON.parse(db.rows[0].evaluation_json), evaluation);
});

test("rejects invalid decisions and mismatched evaluations", async () => {
  const db = fakeDb();
  await assert.rejects(() => recordEvaluationReview(db, { hypothesisId: "h1", decision: "auto_accept", evaluation: { hypothesisId: "h1" } }));
  await assert.rejects(() => recordEvaluationReview(db, { hypothesisId: "h1", decision: "accept", evaluation: { hypothesisId: "h2" } }));
  assert.equal(db.rows.length, 0);
});

test("lists review history with parsed evaluation and bounded limit", async () => {
  const db = fakeDb();
  const evaluation = { hypothesisId: "h1", recommendation: "supported" };
  await recordEvaluationReview(db, { hypothesisId: "h1", decision: "accept", evaluation });
  const result = await listEvaluationReviews(db, { limit: 500 });
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].evaluation, evaluation);
  assert.equal(result[0].decision, "accept");
});
