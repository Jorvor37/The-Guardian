import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const codexModels = ['gpt-6-astra', 'gpt-6-luna'];
const probes = new Map();
export async function codexText(executable, model, prompt, schema) {
  if (!executable || !codexModels.includes(model)) throw Error('Unsupported Codex model or missing client.');
  const cwd = await mkdtemp(join(tmpdir(), 'guardian-text-'));
  const started = Date.now();
  try {
    const args = ['exec','--ignore-user-config','--ephemeral','--sandbox','read-only','--no-subagents','--no-read-memories','--web-search','disabled','--skip-git-repo-check','--disable','apps','--disable','plugins','--disable','shell_tool','--disable','unified_exec','--model',model,'--json'];
    if (schema) args.push('--effort','xhigh','--output-schema',schema);
    args.push('-');
    const output = await new Promise((resolve,reject)=>{
      const child=execFile(executable,args,{cwd,windowsHide:true,timeout:120000,maxBuffer:2000000},(err,stdout)=>{
        if(err) return reject(Error('Codex could not complete a request for '+model+' (exit '+(err.code??'timeout')+'). Check Codex login and account model access.'));
        resolve(stdout);
      });
      child.stdin.on('error',()=>{});
      child.stdin.end(prompt);
    });
    const events=output.trim().split(/\r?\n/).map(line=>JSON.parse(line));
    const reply=events.filter(e=>e.type==='item.completed' && e.item?.type==='agent_message').at(-1)?.item.text;
    const usage=events.find(e=>e.type==='turn.completed')?.usage;
    if(!reply || !usage) throw Error('Codex returned no completed response for '+model);
    return {response:reply,prompt_eval_count:usage.input_tokens,eval_count:usage.output_tokens,total_duration:(Date.now()-started)*1e6};
  } finally { await rm(cwd,{recursive:true,force:true}); }
}
export async function verifyCodex(executable,model) {
  if(!codexModels.includes(model)) return false;
  const hit=probes.get(model);
  if(hit && Date.now()-hit.at<300000) return hit.result;
  const result=codexText(executable,model,'Reply with exactly READY. No tools.').then(r=>r.response.trim()==='READY').catch(()=>false);
  probes.set(model,{at:Date.now(),result});
  const ok=await result;
  if(!ok) probes.delete(model);
  return ok;
}

