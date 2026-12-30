import {future,difference} from './future.js';
const $=id=>document.getElementById(id);
const val=id=>$(id).value.trim();
const num=id=>$(id).valueAsNumber;
const node=(tag,text,cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;};
const button=(label,run)=>{const b=node('button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await run();}catch(e){notify(e.message);}finally{b.disabled=false;}};return b;};
let timer, conversationId, plans=[], facts=[], busy=false;
function notify(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4600);}
function lock(message=''){$('app').hidden=true;$('login').hidden=false;$('loginError').textContent=message;}
async function api(path,data,method=data?'POST':'GET'){
  const response=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
  if(response.status===401&&path!=='login')lock('Sitzung abgelaufen. Bitte wieder anmelden. Dein Entwurf bleibt hier.');
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.error||result?.answer||`Anfrage fehlgeschlagen (${response.status}).`);
  return result;
}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich'}).format(new Date());
function show(page){
  for(const section of document.querySelectorAll('main>section'))section.hidden=section.id!==page;
  for(const tab of document.querySelectorAll('nav button'))tab.setAttribute('aria-current',tab.dataset.page===page?'page':'false');
  window.scrollTo(0,0);
  if(page==='runs')runs().catch(e=>notify(e.message));
  if(page==='tools')tools().catch(e=>notify(e.message));
  if(page==='journal'||page==='memory')refresh().catch(e=>notify(e.message));
}
for(const el of document.querySelectorAll('[data-page]'))el.onclick=()=>show(el.dataset.page);
document.onvisibilitychange=()=>document.body.classList.toggle('paused',document.hidden);
$('motion').onclick=()=>{$('core').hidden=!$('core').hidden;show('home');};
async function openChat(id){
  if(busy)return;
  const messages=id?(await api('history?conversationId='+encodeURIComponent(id))).messages:[];
  conversationId=id;$('conversations').value=id;$('chat').replaceChildren();
  for(const m of messages)bubble(m.content,m.role);
}
function bubble(text,role=''){const el=node('article',text,role);$('chat').append(el);$('chat').scrollTop=$('chat').scrollHeight;return el;}
function listChats(chats){$('conversations').replaceChildren(new Option('Neues Gespräch',''),...chats.map(c=>new Option(c.title,c.id)));}
async function enter(){
  const {conversations}=await api('conversations');listChats(conversations);
  await openChat(conversations.some(c=>c.id===conversationId)?conversationId:conversations[0]?.id||'');
  $('login').hidden=true;$('app').hidden=false;show('home');
  await Promise.allSettled([refresh().catch(e=>notify(e.message)),api('orbit/status').then(s=>{$('mode').textContent=s.modelReady?'KI-KONTINGENT KONFIGURIERT':'PLANUNG VERFÜGBAR · KI NICHT AKTIV';$('system').textContent=s.message;})]);
}
$('login').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await api('login',{pin:val('pin')});$('pin').value='';await enter();}catch(e){lock(e.message);}finally{b.disabled=false;}};
$('logout').onclick=async()=>{try{await api('logout',{});location.reload();}catch(e){notify(e.message);}};
$('newChatTop').onclick=()=>openChat('');
$('conversations').onchange=e=>openChat(e.target.value).catch(err=>notify(err.message));
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){e.preventDefault();$('composer').requestSubmit();}};
$('composer').onsubmit=async e=>{
  e.preventDefault();const message=val('question'),route=val('route');if(!message||busy)return;
  busy=true;$('core').dataset.busy='true';
  for(const id of ['send','conversations','newChatTop','route','question'])$(id).disabled=true;
  const pending=bubble('Auftrag wird geprüft …');
  try{
    if(!conversationId&&route!=='workflows'){
      const {conversation}=await api('conversations',{});conversationId=conversation.id;
      $('conversations').add(new Option(conversation.title,conversationId));$('conversations').value=conversationId;
    }
    const data=await api(route,{task:message,message,conversationId,requestId:crypto.randomUUID()});
    const text=data.answer||(data.workflowId?'Im Hintergrund eingereiht. Ergebnis unter Aktivität.':'');
    if(!text)throw Error('Keine Antwort. Bitte Status prüfen.');
    pending.remove();bubble(message,'user');bubble(text);
    if(data.verification?.note)bubble(data.verification.note);
    if(data.references?.length)bubble('Verwendetes Wissen: '+data.references.map(x=>x.fact).join(' · '));
    $('question').value='';
    if(route!=='workflows')$('conversations').selectedOptions[0].text=message.slice(0,54);
  }catch(e){pending.textContent=e.message;pending.className='warning';}
  finally{busy=false;$('core').dataset.busy='false';for(const id of ['send','conversations','newChatTop','route','question'])$(id).disabled=false;}
};
let editing=null, baseline=null, intent=crypto.randomUUID(), planId=crypto.randomUUID(), saving=false;
function draft(){
  const money=val('limit')!=='';
  const cents=id=>{const n=num(id);if(!Number.isFinite(n)||Math.abs(Math.round(n*100)-n*100)>1e-7)throw Error('Kosten für beide Wege in CHF mit höchstens zwei Nachkommastellen angeben.');return Math.round(n*100);};
  return {goal:val('goal'),minutes:num('minutes'),check:num('check'),preference:val('pref'),limit:money?cents('limit'):null,
    paths:['A','B'].map(k=>({name:val('name'+k),work:num('work'+k),step:val('step'+k),cost:money?cents('cost'+k):null})),
    assumption:val('assumption'),test:val('test'),delay:val('delay')};
}
function preview(){
  const host=$('preview');host.replaceChildren();$('save').disabled=true;$('planError').textContent='';$('pick').replaceChildren();$('delta').textContent='';
  const n=num('minutes');$('available').textContent=Number.isFinite(n)?`${n} Minuten`:'Zeit einstellen';
  if(Number.isFinite(n)){$('slider').max=Math.max(180,n);$('slider').value=n;}
  if(['goal','nameA','nameB','workA','workB','minutes','check'].some(k=>!val(k))){host.append(node('p','Beschreibe dein Ziel, die beiden Wege und deine Zeitschätzungen.'));return;}
  try{
    const a=future(draft());baseline??=a;
    const max=Math.max(n,...a.options.map(o=>o.total));$('slider').max=Math.max(180,max);
    for(const p of a.options){
      const row=node('article','',p.fits?'':'over');
      const deficits=[p.missing?`${p.missing} Min. fehlen`:'',p.over?`CHF ${(p.over/100).toFixed(2)} fehlen`:''].filter(Boolean);
      row.append(node('strong',`${p.id} · ${p.name}`),node('div',`${p.work} + ${a.snapshot.check} = ${p.total} Min. · ${deficits.join(' / ')||'passt'}`));
      const bar=node('div','','bar'),fill=node('div','');fill.style.width=100*p.total/max+'%';bar.append(fill);row.append(bar);host.append(row);
    }
    host.append(node('h3',a.recommended?`Empfehlung: ${a.recommended}`:'Wahl offen'),node('p',a.reason));
    if(a.thresholds.length)host.append(node('p','Zeitgrenzen: '+a.thresholds.join(' / ')+' Min. bei gleichen Kosten.'));
    if(a.snapshot.test)host.append(node('p','Gemeinsam prüfen: '+a.snapshot.test));
    if(a.snapshot.delay)host.append(node('p','Verschieben: '+a.snapshot.delay));
    const step=a.options.find(o=>o.id===a.recommended)?.step;if(step)host.append(node('p','Nächster Schritt: '+step));
    $('delta').textContent=difference(baseline,a);
    $('pick').add(new Option('Bitte wählen',''));
    for(const p of a.options.filter(o=>o.fits))$('pick').add(new Option(`${p.id} · ${p.name}`,p.id));
    $('pick').value=a.recommended||'';$('save').disabled=saving||!a.options.some(o=>o.fits);
  }catch(e){host.append(node('p',e.message,'warning'));}
}
$('scenario').oninput=e=>{intent=crypto.randomUUID();if(e.target.id==='pick'||e.target.id==='source')return;if(e.target.id==='slider')$('minutes').value=$('slider').value;preview();};
$('baseline').onclick=()=>{try{baseline=future(draft());preview();}catch{notify('Erst die beiden Wege vollständig ausfüllen.');}};
function reset(){editing=null;baseline=null;intent=crypto.randomUUID();planId=crypto.randomUUID();$('scenario').reset();$('detail').open=false;preview();}
$('discard').onclick=()=>{reset();show('home');};
$('asPlan').onclick=()=>{const text=val('question');if(text.length>900)return notify('Bitte das Ziel auf 900 Zeichen kürzen.');if((editing||val('goal'))&&!confirm('Bisherige Vorschau ersetzen?'))return;reset();$('goal').value=text;const m=text.match(/\b(\d{1,4})\s*min(?:uten)?\b/i);if(m)$('minutes').value=m[1];show('plan');preview();};
function edit(card){
  if((editing||val('goal'))&&!confirm('Bisherige Vorschau ersetzen?'))return;
  reset();editing=card;baseline=card.snapshot;planId=card.id;
  const s=baseline.snapshot;
  for(const k of ['goal','minutes','check','assumption','test','delay'])$(k).value=s[k];
  $('pref').value=s.preference;$('limit').value=s.limit===null?'':s.limit/100;$('reviewOn').value=card.review_on||'';
  for(const p of baseline.options){for(const k of ['name','work','step'])$(k+p.id).value=p[k];$('cost'+p.id).value=p.cost===null?'':p.cost/100;}
  $('source').value=card.source_id||'';$('detail').open=!!card.source_id;
  show('plan');preview();if(card.stale)$('planError').textContent='Quelle geändert oder entfernt. Prüfe die neue Grundlage, bevor du übernimmst.';
}
$('scenario').onsubmit=async e=>{
  e.preventDefault();if(saving)return;saving=true;$('save').disabled=true;
  try{
    const source=facts.find(x=>x.id===val('source'));
    if(editing?.stale&&!confirm('Hast du den geänderten oder fehlenden Bezug geprüft und möchtest diese Version speichern?'))return;
    const body={id:planId,requestId:intent,revision:editing?.revision??0,input:draft(),selected:val('pick'),reviewOn:val('reviewOn')||null,source:source?{id:source.id,updated_at:source.updated_at}:null};
    await api('decisions',body);reset();show('journal');notify('Plan gespeichert. Keine externe Ausführung.');
  }catch(e){$('planError').textContent=e.message;}finally{saving=false;$('save').disabled=!$('pick').options.length;}
};
function display(){
  const due=plans.filter(x=>!x.outcome&&(x.stale||(x.review_on&&x.review_on<=today())));
  $('notice').hidden=!due.length;$('notice').textContent=due.length+' Pläne prüfen →';
  const host=$('plans');host.replaceChildren();if(!plans.length)host.append(node('p','Noch kein Plan übernommen.'));
  for(const card of plans){
    const a=card.snapshot, s=a.snapshot, p=a.options.find(x=>x.id===card.selected);
    const box=node('article','','box');box.append(node('small',`VERSION ${card.revision} · ${card.review_on?'PRÜFEN AM '+card.review_on:'OHNE TERMIN'}`),node('h2',s.goal),node('p',`Deine Wahl: ${p.id} · ${p.name} · ${p.total} von ${s.minutes} Min.\n${a.reason}`));
    if(p.step)box.append(node('p','Als Nächstes: '+p.step));
    if(card.stale)box.append(node('p','Verknüpftes Wissen geändert oder entfernt. Bitte prüfen.','warning'));
    if(card.outcome)box.append(node('p','Dein Ergebnis: '+card.outcome));else box.append(button('Was wäre, wenn?',()=>edit(card)),button('Ergebnis eintragen',async()=>{
      const outcome=prompt('Was ist wirklich passiert? Ergebnis wird einmalig gespeichert.');if(!outcome?.trim())return;
      await api('decisions/'+card.id+'/outcome',{revision:card.revision,outcome});await refresh();}));
    box.append(button('Verlauf',async()=>{const history=await api('decisions/'+card.id);box.querySelector('pre')?.remove();box.append(node('pre',history.decisions.map(x=>`V${x.revision} · ${x.created_at}\n${x.snapshot.snapshot.goal}\n${x.snapshot.options.map(o=>o.id+': '+o.name+' ('+o.total+' Min.)').join(' / ')}\n${x.snapshot.reason}\nAnnahme: ${x.snapshot.snapshot.assumption||'offen'}\nWahl: ${x.selected} · Ergebnis: ${x.outcome||'offen'}`).join('\n\n')));}));host.append(box);
  }
  const memory=$('facts');memory.replaceChildren();if(!facts.length)memory.append(node('p','Noch kein Wissen gespeichert.'));
  for(const f of facts){
    const box=node('article','','box'),related=plans.filter(p=>p.source_id===f.id&&!p.outcome).map(p=>p.snapshot.snapshot.goal);
    box.append(node('small','GESPEICHERT · '+f.updated_at.slice(0,10)),node('p',f.fact),node('p','Verknüpfte offene Pläne: '+(related.join(' · ')||'keine')),
      button('Korrigieren',async()=>{const fact=prompt('Korrektur:',f.fact);if(!fact?.trim()||fact===f.fact)return;await api('memory/'+f.id,{fact,updated_at:f.updated_at},'PATCH');await refresh();}),
      button('Vergessen',async()=>{if(!confirm('Erinnerung entfernen? Bestehende Pläne und Chats bleiben erhalten.'))return;await api('memory/'+f.id,null,'DELETE');await refresh();}));memory.append(box);
  }
}
async function refresh(){
  const [d,m]=await Promise.all([api('decisions'),api('memory')]);plans=d.decisions;
  const selected=val('source'),previous=facts.find(x=>x.id===selected);facts=m.facts;
  $('source').replaceChildren(new Option('Keine Verknüpfung',''),...facts.map(f=>new Option(f.fact,f.id)));
  $('source').value=selected;
  if(previous&&!facts.some(x=>x.id===previous.id&&x.updated_at===previous.updated_at)){
    $('source').add(new Option('Geändert – erneut wählen',''));$('source').selectedIndex=$('source').options.length-1;
    $('planError').textContent='Quelle geändert. Verknüpfung erneut wählen.';
  }
  display();
}
$('addMemory').onsubmit=async e=>{e.preventDefault();try{await api('memory',{fact:val('fact')});$('fact').value='';await refresh();}catch(e){notify(e.message);}};
async function runs(){
  const host=$('runList'),data=await api('agent/runs');host.replaceChildren();if(!data.runs.length)host.append(node('p','Noch keine Läufe.'));
  for(const x of data.runs){const box=node('article','','box');box.append(node('small',x.status),node('h3',x.task),node('p',x.summary),button('Details',async()=>{
    const {run}=await api('agent/runs/'+x.id);box.querySelector('pre')?.remove();box.append(node('pre',JSON.stringify({plan:run.plan,ergebnis:run.result,fehler:run.error},null,2)));
    if(run.status==='awaiting_approval'&&!box.querySelector('.reject')){const reject=button('Ablehnen',async()=>{await api('agent/approve',{runId:x.id,approved:false});await runs();});reject.className='reject';box.append(reject,node('p','Externe Browseraktionen bleiben in dieser Version gesperrt.'));}
  }));host.append(box);}
}
async function tools(){
  const [a,s,k]=await Promise.all([api('agents/catalog'),api('schedules'),api('skills')]);
  $('roster').textContent=a.agents.map(x=>x.name).join(' · ');$('skills').textContent=k.skills.map(x=>x.name).join(' · ')||'Keine Skills gespeichert.';
  $('schedules').replaceChildren();for(const x of s.schedules){const el=node('article','','box');el.append(node('p',x.name+' · '+x.interval_minutes+' Min.'),button(x.enabled?'Pausieren':'Fortsetzen',async()=>{await api('schedules/'+x.id,{enabled:!x.enabled},'PATCH');await tools();}));$('schedules').append(el);}
}
$('schedule').onsubmit=async e=>{e.preventDefault();try{await api('schedules',{name:val('scheduleName'),task:val('task'),intervalMinutes:num('interval')});$('schedule').reset();await tools();}catch(e){notify(e.message);}};
preview();
try{if((await api('session')).authenticated)await enter();else lock();}catch(e){lock(e.message);}
