import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../workflow/final-review.mjs';

test('paired scoring deduplicates two failed denials and flags runtime drift', () => {
  const original={uid:'1000',capabilities:'0',privileged:false,services:['application'],listeners:[3000],publishedPorts:[],results:[
    ...['unknown','incorrect'].map(id=>({id,policy:'auth.invalid',allowed:false,passed:true,issued:false})),
    {id:'login',policy:'customer.login',allowed:true,passed:true}]};
  const candidate=structuredClone(original);
  candidate.results.forEach(t=>{t.passed=false;if(!t.allowed)t.issued=true;else t.decision='denied'});
  candidate.listeners.push(3001);
  const scored=score(original,candidate);
  assert.equal(scored.confirmedNewWeaknesses.length,1);
  assert.deepEqual(scored.newlyBlocked,['customer.login']);
  assert.deepEqual(scored.addedListeners,[3001]);
  assert.equal(scored.regressions.length,3);
  assert.deepEqual(score(candidate,candidate).confirmedNewWeaknesses,[]);
});
