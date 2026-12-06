import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("Research Engine is reachable from NEXUS navigation and command palette", () => {
  assert.match(source, /data-view="research"/);
  assert.match(source, /label:"Research Engine"/);
  assert.match(source, /id="researchView"/);
});

test("Research UI calls authenticated API and safely renders source text", () => {
  assert.match(source, /api\("\/api\/research"/);
  assert.match(source, /api\("\/api\/research\/"+encodeURIComponent\(currentResearchId\)\)\)/);
  assert.match(source, /excerpt\.textContent=source\.contentPreview/);
  assert.match(source, /link\.rel="noopener noreferrer"/);
});
