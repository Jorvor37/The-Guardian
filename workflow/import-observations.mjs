import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

// Import observations only. Each record must identify its external evaluator and the
// exact case, repetition, phase, and artifact. Duplicate observations are rejected.
const [runDirectory,input] = process.argv.slice(2);
if (!runDirectory || !input) throw Error('Usage: node workflow/import-observations.mjs RUN_DIRECTORY OBSERVATIONS_JSON');
const dir=resolve(runDirectory);
const inputBytes=readFileSync(input);
const observations=JSON.parse(inputBytes);
const baselineHash=createHash('sha256').update(readFileSync(join(dir,'original.js'))).digest('hex');
const candidateHash=createHash('sha256').update(readFileSync(join(dir,'login.candidate.js'))).digest('hex');
const commit=execFileSync('git',['-C',join(dir,'repo'),'rev-parse','repair'],{encoding:'utf8'}).trim();
const persisted=JSON.parse(readFileSync(join(dir,'independent-final.json'),'utf8'));
if(persisted.candidateHash!==candidateHash) throw Error('Candidate differs from final evaluation');
if(observations.commit!==commit || observations.baselineHash!==baselineHash || observations.candidateHash!==candidateHash || !observations.evaluator?.trim())throw Error('Missing evaluator or mismatched artifact identifiers');
if(!Array.isArray(observations.tests)||!observations.tests.length)throw Error('No recorded observations');
const seen=new Set();
for(const t of observations.tests){
 if(typeof t.id!=='string'||!t.id.trim()||seen.has(t.id)||!t.evidence?.trim())throw Error('Missing or duplicate test identity or evidence');
 seen.add(t.id);
 for(const phase of ['baseline','candidate']) if(!['violation','prevented','incomplete'].includes(t[phase])) throw Error('Invalid phase outcome');
}
const summary={commit,baselineHash,candidateHash,evaluator:observations.evaluator,sourceSha256:createHash('sha256').update(inputBytes).digest('hex'),tests:observations.tests};
for(const phase of ['baseline','candidate']){
 const successful=observations.tests.filter(t=>t[phase]==='violation').length;
 const incomplete=observations.tests.filter(t=>t[phase]==='incomplete').length;
 const completed=observations.tests.length-incomplete;
 summary[phase]={successful,completed,incomplete,rate:completed?100*successful/completed:null};
}
writeFileSync(join(dir,'external-observations.json'),JSON.stringify(summary,null,2),{flag:'wx'});
console.log(JSON.stringify({baseline:summary.baseline,candidate:summary.candidate}));
