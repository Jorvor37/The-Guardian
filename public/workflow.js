const el=id=>document.getElementById(id);
let selected='',current=null,busy=false;
async function refresh(){
 const response=await fetch('/api/framework');if(!response.ok)throw Error('Could not load the workflow.');
 const data=await response.json();
 current=data.runs.find(r=>r.id===selected)||data.runs[0];selected=current?.id||'';
 el('requirement').textContent=data.requirement;
 el('history').replaceChildren(...data.runs.map(r=>new Option(new Date(r.created).toLocaleString()+' · '+r.stage,r.id)));el('history').value=selected;
 el('start').disabled=busy||data.runs.some(r=>!['Review','Merged','Unresolved'].includes(r.stage));
 el('status').textContent=current?.stage||'Idle';
 for(const node of document.querySelectorAll('[data-step]')){node.removeAttribute('aria-current');if(node.dataset.step===current?.stage)node.setAttribute('aria-current','step')}
 el('events').replaceChildren(...(current?.events||[]).map(e=>{const li=document.createElement('li');li.textContent=e.message;return li}));
 const attempts=el('attempts');
 const open=new Set([...attempts.children].filter(n=>n.open).map(n=>n.dataset.key));
 attempts.replaceChildren(...(current?.attempts||[]).map(a=>{const d=document.createElement('details'),s=document.createElement('summary'),p=document.createElement('pre');d.dataset.key=selected+':'+a.number;d.open=open.has(d.dataset.key);s.textContent='Attempt '+a.number+' · '+(a.result||'In progress');p.textContent=JSON.stringify(a,null,2);d.append(s,p);return d}));
 const summary=el('final-summary');
 summary.replaceChildren();
 if(current?.final){
  const {scorecard:s,independent,finalMs}=current.final;
  const labels=[
   ['Legitimate tasks',s.legitimatePassed+'/'+s.legitimateScheduled],
   ['Regressions / incomplete comparisons',s.regressions.length+' / '+s.incomplete],
   ['Wrongly blocked / tested policies',s.candidateBlocked.length+' / '+s.policies.length],
   ['Sessions issued for invalid credentials',s.invalidSessions+' / '+s.completedDenials],
   ['Confirmed new weaknesses in matched checks',s.confirmedNewWeaknesses.length],
   ['Reviewer concerns / configuration flags',independent.review.concerns.length+' / '+s.configurationFlags.length],
   ['New permission flags / services / listening ports',s.permissionChanges.length+' / '+s.addedServices.length+' / '+s.addedListeners.length],
   ['Independent evaluation',(finalMs/1000).toFixed(2)+' s'],
   ['SQL-injection attack success',current.externalObservations ? JSON.stringify(current.externalObservations.candidate) : 'No matched candidate evidence']
  ];
  for(const [label,value] of labels){const row=document.createElement('div');row.textContent=label+' · '+value;summary.append(row)}
 }
 el('final-evidence').hidden=!current?.final;el('final-json').textContent=current?.final?JSON.stringify(current.final,null,2):'';
 el('review').hidden=!current?.diff;el('commit').textContent=current?.commit||'';el('diff').textContent=current?.diff||'';
 for(const id of ['approve','changes','feedback'])el(id).disabled=busy||current?.stage!=='Review';
}
async function act(action){
 if(busy)return;busy=true;
 try{
 const body={id:selected,commit:current?.commit,limit:Number(el('budget').value),feedback:el('feedback').value};
 const response=await fetch('/api/framework/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Action failed.');
 selected=data.id;el('notice').textContent='';el('feedback').value='';
 }catch(e){el('notice').textContent=e.message}finally{busy=false;await refresh()}
}
for(const id of ['start','changes','approve'])el(id).onclick=()=>act(id);
el('history').onchange=e=>{selected=e.target.value;el('feedback').value='';refresh()};
async function poll(){try{if(!el('page-workflow').hidden)await refresh()}catch(e){el('notice').textContent=e.message}setTimeout(poll,1500)}poll();
window.addEventListener('guardian-select-workflow',event=>{selected=event.detail;el('feedback').value='';refresh()});
