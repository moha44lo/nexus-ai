import test from 'node:test';
import assert from 'node:assert/strict';
import {future,difference} from '../public/future.js';
const plan={goal:'Demo',minutes:45,check:5,preference:'A',paths:[{name:'Voll',work:40,cost:500},{name:'Kurz',work:20,cost:100}]};
for(const [minutes,want] of [[24,null],[25,'B'],[44,'B'],[45,'A']])test('Decision at '+minutes+' minutes',()=>assert.equal(future({...plan,minutes}).recommended,want));
test('No fabricated preference or accidental spend',()=>{
  assert.equal(future({...plan,preference:''}).recommended,null);
  assert.equal(future({...plan,limit:200}).recommended,'B');
  assert.equal(future({...plan,limit:0}).recommended,null);
});
test('Preview is deterministic, explains its delta and does not mutate inputs',()=>{
  const before=future(plan),other=future({...plan,minutes:44});
  assert.match(difference(before,other),/A → B/);
  assert.deepEqual(before.thresholds,[25,45]);
  assert.deepEqual(future(plan),before);
  assert.equal(plan.minutes,45);
  for(const minutes of [-1,1.2,null,'',NaN,Infinity])assert.throws(()=>future({...plan,minutes}));
});
