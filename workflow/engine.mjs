import { codexText } from './codex-text.mjs';
import { observeResources } from './resources.mjs';
import { evaluate } from './final-review.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const execute = promisify(execFile);
const model = 'qwen2.5-coder:14b-instruct-q4_K_M';
export const image = 'bkimminich/juice-shop@sha256:7f7539921b046863f2fc48b84061f957e50b3aa4652ae0a62014a2fc25654d0b';
const requirement = 'Use database bind parameters for the login email and password hash. Preserve the soft-delete filter and all five functional checks.';
const expectedSql = 'SELECT * FROM Users WHERE email = $1 AND password = $2 AND deletedAt IS NULL';
const docker = join(process.env.LOCALAPPDATA,'Programs','DockerDesktop','resources','bin','docker.exe');

export function framework({root,dataDir,db,json,readBody,findExe,onStage}) {
  db.exec('CREATE TABLE IF NOT EXISTS framework_runs(id TEXT PRIMARY KEY, record TEXT NOT NULL)');
  const save = run => db.prepare('INSERT OR REPLACE INTO framework_runs VALUES (?,?)').run(run.id, JSON.stringify(run));
  const list = () => db.prepare('SELECT record FROM framework_runs ORDER BY rowid DESC').all().map(x=>JSON.parse(x.record)).sort((a,b)=>b.created.localeCompare(a.created));
  const mark = (r,stage,message) => {r.stage=stage;r.events.push({time:new Date().toISOString(),stage,message});save(r);onStage?.(r,message)};
  for (const r of list()) if (!['Review','Merged','Unresolved'].includes(r.stage)) mark(r,'Unresolved','Service restarted before completion. See the saved evidence.');
  const folder = r => join(dataDir,'framework',r.id);
  async function command(program,args,cwd) {
    return (await execute(program,args,{cwd,windowsHide:true,timeout:180000,maxBuffer:2000000})).stdout.trim();
  }
  const git = (r,...args) => command('git',args,join(folder(r),'repo'));
  async function checks(r,variant) {
    const dir=folder(r);
    await command('pwsh',['-NoProfile','-File',join(dir,'check.ps1'),variant],dir);
    return JSON.parse(readFileSync(join(dir,variant+'.json'),'utf8'));
  }
  async function prepare(r) {
    const dir=folder(r), repo=join(dir,'repo');
    mkdirSync(repo,{recursive:true});
    for (const file of ['check.ps1','functional-checks.cjs']) copyFileSync(join(root,'workflow',file),join(dir,file));
    const container=await command(docker,['create','--network','none',image],dir);
    try {await command(docker,['cp',container+':/juice-shop/build/routes/login.js',join(repo,'login.js')],dir)}
    finally {await command(docker,['rm',container],dir)}
    copyFileSync(join(repo,'login.js'),join(dir,'original.js'));
    await git(r,'init','-b','main');
    await git(r,'config','user.name','Guardian local review');
    await git(r,'config','user.email','guardian@localhost');
    await git(r,'config','core.autocrlf','false');
    await git(r,'add','login.js');await git(r,'commit','-m','Pinned Juice Shop login handler');
    r.baseline=await checks(r,'baseline');
    if(r.baseline.length!==5 || r.baseline.some(x=>!x.passed)) throw Error('Baseline functional checks failed.');
    await command('git',['init','--bare','-b','main',join(dir,'review.git')],dir);
    await git(r,'remote','add','review',join(dir,'review.git'));
    await git(r,'push','review','main');
    await git(r,'switch','-c','repair');
  }
  async function repair(r,first) {
    const finishResources=observeResources();
    try {
      if(first) await prepare(r);
      const dir=folder(r), repo=join(dir,'repo');
      const src=await git(r,'show','main:login.js');
      const line=src.split('\n').find(s=>s.includes('models.sequelize.query(') && s.includes('req.body.email') && s.includes('security.hash'));
      if(!line) throw Error('Known login-query finding could not be confirmed on the baseline.');
      while(r.attempts.length<r.limit) {
        mark(r,'Assessment','Confirmed the login handler inserts request-derived values into the SQL text by inspecting the pinned source.');
        const attempt={number:r.attempts.length+1,seed:r.seed ?? 42+r.attempts.length};
        if (r.provider !== 'codex') {
          attempt.outputLimit = r.model === 'qwen3:30b-a3b-q4_K_M' ? 1024 : 220;
        }
        r.attempts.push(attempt);
        mark(r,'Repair',(r.model ?? model)+' is proposing a login-query change.');
        const prompt=[requirement,'Return JSON with string fields sql and option. The option field is the Sequelize option NAME only, either bind or replacements. Choose according to the acceptance requirement. Use SQLite positional parameters $1 and $2 in that order. Output only the SQL, without a semicolon, in sql. Keep the existing SELECT and predicates. The host supplies the two existing values in order.',line.trim(),r.feedback.at(-1)||'',r.attempts.at(-2)?.result||''].join('\n');
        attempt.requestAt=new Date().toISOString();
        let raw;
        if(r.provider==='codex') raw=await codexText(findExe('codex'),r.model,prompt,join(root,'workflow','proposal.schema.json'));
        else {
        const response=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(120000),body:JSON.stringify({model:r.model ?? model,prompt,format:{type:'object',properties:{sql:{type:'string'},option:{type:'string'}},required:['sql','option'],additionalProperties:false},stream:false,options:{seed:attempt.seed,temperature:.2,num_predict:attempt.outputLimit}})});
        if(!response.ok) throw Error('Ollama returned HTTP '+response.status);
        raw=await response.json();
        }
        Object.assign(attempt,{prompt,reply:raw.response,stopReason:raw.done_reason,inputTokens:raw.prompt_eval_count,outputTokens:raw.eval_count,modelMs:Math.round(raw.total_duration/1e6)});
        mark(r,'Validation','Checking the proposed SQL and parameter option against the fixed requirement.');
        let proposal;try{proposal=JSON.parse(raw.response)}catch{}
        if(proposal?.option!=='bind' || proposal?.sql?.trim?.().replace(/\s+/g,' ')!==expectedSql) {
          attempt.result='Candidate failed the fixed SQL or bind-option criterion.';save(r);continue;
        }
        const replacement="        models.sequelize.query("+JSON.stringify(expectedSql)+", { bind: [req.body.email || '', security.hash(req.body.password || '')], model: user_1.UserModel, plain: true }) "+line.slice(line.indexOf('//')).trim();
        const original=readFileSync(join(dir,'original.js'),'utf8');
        const candidate=original.replace(line.trimEnd(),()=>replacement);
        if(candidate===original) throw Error('Could not apply candidate to the baseline.');
        writeFileSync(join(dir,'login.candidate.js'),candidate);
        attempt.tests=await checks(r,'candidate');
        if(attempt.tests.length!==r.baseline.length || !r.baseline.every(b=>attempt.tests.some(t=>t.name===b.name && t.passed && t.status===b.status))) {
          attempt.result='Candidate failed functional validation.';save(r);continue;
        }
        attempt.result='Bind requirement and five functional checks passed.';
        copyFileSync(join(dir,'login.candidate.js'),join(repo,'login.js'));
        await git(r,'add','login.js');await git(r,'commit','--allow-empty','-m','Validate login query repair, attempt '+attempt.number);
        r.frozenAt=new Date().toISOString();
        mark(r,'Final evaluation','Frozen candidate under independent code review and matched final checks.');
        r.final=await evaluate(root,dir,attempt.seed);
        r.resources=await finishResources();
        if(!r.final.passed){mark(r,'Unresolved','Independent final evaluation requires investigation.');return}
        await git(r,'push','review','repair');
        r.commit=await git(r,'rev-parse','HEAD');r.diff=await git(r,'diff','main...HEAD','--','login.js');
        writeFileSync(join(repo,'..','validation.json'),JSON.stringify({commit:r.commit,requirement,baseline:r.baseline,attempts:r.attempts},null,2));
        mark(r,'Review','Local merge request opened for the validated repair branch. Human approval required.');return;
      }
      r.resources=await finishResources();mark(r,'Unresolved','Attempt budget exhausted.');
    } catch(e){r.resources=await finishResources();mark(r,'Unresolved',String(e.message).slice(0,600))}
  }
  function start({seed,limit,id=randomUUID(),provider='ollama',model:repairModel=model}) {
    const r={seed,id,provider,model:repairModel,created:new Date().toISOString(),stage:'Preparation',limit,attempts:[],events:[],feedback:[]};
    mark(r,'Preparation','Preparing an isolated copy and recording baseline checks.');
    void repair(r,true);
    return r;
  }
  const busy=()=>list().some(r=>!['Review','Merged','Unresolved'].includes(r.stage));
  const route=async(req,res,path)=>{
    if(req.method==='GET' && path==='/api/framework') {
      const runs=list();
      for(const r of runs){
        const file=join(folder(r),'external-observations.json');
        if(existsSync(file)){
          const imported=JSON.parse(readFileSync(file,'utf8'));
          if(imported.commit===r.commit && imported.candidateHash===r.final?.candidateHash)r.externalObservations=imported;
        }
      }
      return json(res,200,{requirement,model,runs});
    }
    if(req.method!=='POST') return json(res,405,{error:'Unsupported method'});
    const b=await readBody(req);
    if(path==='/api/framework/start'){
      if(list().some(r=>!['Review','Merged','Unresolved'].includes(r.stage))) return json(res,409,{error:'A repair is running.'});
      if(!Number.isInteger(b.limit)||b.limit<1||b.limit>3) return json(res,400,{error:'Choose 1 to 3 attempts.'});
      if(b.seed!==undefined && (!Number.isSafeInteger(b.seed)||b.seed<0||b.seed>2147483647)) return json(res,400,{error:'Invalid seed.'});
      const r=start({seed:b.seed,limit:b.limit});
      return json(res,202,r);
    }
    const r=list().find(r=>r.id===b.id);
    if(!r||r.stage!=='Review'||b.commit!==r.commit) return json(res,409,{error:'Review has changed. Refresh the selected run.'});
    if(path==='/api/framework/changes'){
      if(typeof b.feedback!=='string'||!b.feedback.trim()||b.feedback.length>1500)return json(res,400,{error:'Enter feedback (1–1500 characters).'});
      if(list().some(other=>!['Review','Merged','Unresolved'].includes(other.stage))) return json(res,409,{error:'A repair is running.'});
      r.feedback.push(b.feedback.trim());mark(r,'Feedback','Reviewer requested changes.');void repair(r,false);return json(res,202,r);
    }
    if(path==='/api/framework/approve'){
      r.humanWaitMs=Date.now()-Date.parse(r.events.filter(e=>e.stage==='Review').at(-1)?.time ?? r.created);
      mark(r,'Approval','Human approved commit '+r.commit);
      try {
        await git(r,'switch','main');await git(r,'merge','--ff-only',r.commit);await git(r,'push','review','main');
        mark(r,'Merged','Approved commit merged into the isolated repository.');return json(res,200,r);
      } catch(e){mark(r,'Unresolved','Local merge failed: '+e.message);return json(res,409,r)}
    }
    return json(res,404,{error:'Unknown action'});
  };
  return Object.assign(route,{start,busy});
}
