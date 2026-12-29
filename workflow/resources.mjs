import {cpus,freemem,totalmem} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
function ticks(){return cpus().reduce((a,c)=>({all:a.all+Object.values(c.times).reduce((x,y)=>x+y,0),idle:a.idle+c.times.idle}),{all:0,idle:0})}
export function observeResources(){
 const start=Date.now(),initial=ticks(),samples=[];
 let busy=false,pending;
 async function sample(){
  if(busy)return;
  busy=true;
  try{
   const {stdout}=await exec('nvidia-smi',['--query-gpu=power.draw,memory.used,utilization.gpu','--format=csv,noheader,nounits'],{windowsHide:true,timeout:3000});
   const [watts,vramMiB,gpuPercent]=stdout.trim().split('\n')[0].split(',').map(Number);
   if([watts,vramMiB,gpuPercent].every(Number.isFinite)) samples.push({time:Date.now(),watts,vramMiB,gpuPercent,usedRamMiB:Math.round((totalmem()-freemem())/1048576)});
  }catch{}finally{busy=false}
 }
 const poll=()=>{if(!busy)pending=sample()};
 poll();const timer=setInterval(poll,1000);
 return async()=>{clearInterval(timer);await pending;await sample();
 const last=ticks(),dt=last.all-initial.all;
 const wh=samples.slice(1).reduce((sum,b,i)=>sum+(b.time-samples[i].time)*(b.watts+samples[i].watts)/7200000,0);
 return {scope:'whole host CPU and RAM; GPU board power sampled from NVIDIA, includes other activity',elapsedMs:Date.now()-start,cpuBusyPercent:dt?100*(1-(last.idle-initial.idle)/dt):null,samples,gpuWh:samples.length>1?wh:null};};
}

