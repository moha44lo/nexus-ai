import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
test('ORBIT controls linked by ID exist once, including the composer',()=>{
  const html=read('index.html'),js=read('app.js');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,id] of js.matchAll(/\$\('([a-zA-Z0-9]+)'\)/g)) assert.ok(ids.includes(id),id);
  assert.match(js,/\$\('composer'\)\.onsubmit/);
});
test('Leaving the question field must not displace the pointer target',()=>{
  const css=read('orbit.css');
  assert.doesNotMatch(css,/#question:focus[^{]*\{[^}]*(?:height|margin|padding|display)\s*:/);
  assert.match(css,/#toast\s*\{[^}]*pointer-events:\s*none/);
});
