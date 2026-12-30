import legacy from './index.js';
import {WorkflowEntrypoint} from 'cloudflare:workers';
import {orbitApi,json} from './orbit-api.js';
import {budget,limit,respond,today,MODEL} from './orbit-routing.js';
import {AGENT_ROSTER} from './orchestrator.js';
const fail=(error,status=400)=>json({error},status);
const legacyPaths=/^\/api\/(?:conversations|skills|schedules(?:\/[a-f0-9-]+)?|agent\/runs(?:\/[a-f0-9-]+)?|memory(?:\/[a-f0-9-]+)?|workflows(?:\/[a-f0-9-]+)?|payhip\/events)$/i;
async function conversation(request,env,analysis){
  const db=env.DB,{message,conversationId,requestId=crypto.randomUUID()}=await request.json();
  if(typeof message!=='string'||!message.trim()||message.length>12000||typeof conversationId!=='string'||!/^[a-f0-9-]{36}$/i.test(requestId))return fail('Nachricht, Gespräch oder Auftrags-ID ungültig.');
  if(!await db.prepare('SELECT id FROM conversations WHERE id=?').bind(conversationId).first())return fail('Gespräch nicht gefunden.',404);
  const claim=await db.prepare(`INSERT OR IGNORE INTO orbit_requests(id,conversation_id,state,created_at) VALUES (?,?,'running',?)`).bind(requestId,conversationId,new Date().toISOString()).run();
  if(!claim.meta.changes)return fail('Auftrag bereits empfangen. Bitte Verlauf prüfen.',409);
  const messages=(await db.prepare('SELECT role,content FROM messages WHERE conversation_id=? ORDER BY created_at DESC,rowid DESC LIMIT 20').bind(conversationId).all()).results.reverse();
  let reply;
  try{
    if(/^\/?status[?!.]?$/i.test(message.trim()))reply={answer:`D1 erreichbar. KI ${env.AI?.run&&limit(env)?'konfiguriert':'nicht aktiv'}. Zukunftsprobe verfügbar.`,calls:0};
    else reply=await respond(budget(env,analysis?3:1),message,JSON.stringify(messages),analysis);
  }catch(e){await db.prepare("UPDATE orbit_requests SET state='failed' WHERE id=?").bind(requestId).run();return fail(e.message,503);}
  const at=new Date().toISOString();
  const insert=(role,text)=>db.prepare('INSERT INTO messages(id,conversation_id,role,content,created_at) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),conversationId,role,text,at);
  const batch=[insert('user',message),insert('assistant',reply.answer),db.prepare(`UPDATE conversations SET updated_at=?,title=CASE WHEN title='Neuer Chat' THEN ? ELSE title END WHERE id=?`).bind(at,message.slice(0,54),conversationId),db.prepare("UPDATE orbit_requests SET state='completed' WHERE id=?").bind(requestId)];
  if(analysis)batch.push(db.prepare(`INSERT INTO agent_runs(id,conversation_id,task,plan_json,status,summary,result_json,created_at,updated_at) VALUES(?,?,?,'{}','needs_review',?,?,?,?)`).bind(requestId,conversationId,message,reply.verification?.note||'Status',JSON.stringify({answer:reply.answer,agents:reply.agents}),at,at));
  await db.batch(batch);return json({...reply,requestId,mode:analysis?'agent':'chat'});
}
async function route(request,env){
  const url=new URL(request.url),p=url.pathname,m=request.method,db=env.DB;
  if(m==='GET'&&['/','/index.html','/orbit.css','/app.js','/future.js'].includes(p))return env.ASSETS.fetch(request);
  if(p==='/health'&&m==='GET')return json({ok:!!db,model:MODEL,bindings:{database:!!db,ai:!!env.AI,workflows:!!env.NEXUS_CORE,browser:!!env.BROWSER}});
  if(m!=='GET'&&request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)return fail('Andere Herkunft nicht erlaubt.',403);
  if(['/api/session','/api/login','/api/logout','/api/payhip/webhook'].includes(p))return legacy.fetch(request,env);
  if(p==='/mcp'){
    const body=await request.clone().json().catch(()=>null);
    if(body?.method==='tools/call'&&['nexus.agent.execute','nexus.workflow.start','nexus.schedules.create','nexus.memory.save'].includes(body.params?.name))return fail('Bitte direkt in NEXUS prüfen und ausführen.',403);
    const response=await legacy.fetch(request,budget(env));
    if(response.ok&&body?.method==='tools/list'){const data=await response.json();if(data.result?.tools)data.result.tools=data.result.tools.filter(x=>!['nexus.agent.execute','nexus.workflow.start','nexus.schedules.create','nexus.memory.save'].includes(x.name));return json(data);}
    return response;
  }
  if(!p.startsWith('/api/'))return fail('Nicht gefunden.',404);
  const auth=await legacy.fetch(new Request(new URL('/api/session',url),{headers:request.headers}),env);
  if(!(await auth.json()).authenticated)return fail('Bitte erneut anmelden.',401);
  if(!db)return fail('D1 nicht verfügbar.',503);
  if(p==='/api/orbit/status'&&m==='GET'){
    const count=await db.prepare('SELECT calls FROM orbit_usage WHERE day=?').bind(today()).first();
    const max=limit(env),n=count?.calls??0,modelReady=!!env.AI?.run&&max>n;
    return json({modelReady,message:`D1 erreichbar. ${modelReady?'KI-Kontingent konfiguriert.':'KI nicht aktiv oder Kontingent erschöpft.'} Heute ${n} von ${max} Aufrufen reserviert (Zürich). Keine Kostenschätzung. Externe Browseraktionen gesperrt.`});
  }
  if(p.startsWith('/api/decisions')||(p==='/api/memory'&&m==='GET')||(p.startsWith('/api/memory/')&&m==='PATCH'))return orbitApi(request,db);
  if(p==='/api/agents/catalog'&&m==='GET')return json({agents:AGENT_ROSTER.filter(x=>x.id!=='social').map(({id,name,title})=>({id,name,title})),maxCalls:3});
  if(p==='/api/history'&&m==='GET'){
    const id=url.searchParams.get('conversationId');if(!id)return fail('Gespräch fehlt.');
    const rows=await db.prepare('SELECT role,content,created_at FROM messages WHERE conversation_id=? ORDER BY created_at DESC,rowid DESC LIMIT 100').bind(id).all();return json({messages:rows.results.reverse()});
  }
  if(m==='POST'&&(p==='/api/chat'||p==='/api/agent'))return conversation(request,env,p==='/api/agent');
  if(m==='POST'&&p==='/api/agent/approve'){
    const body=await request.json();if(body.approved!==false)return fail('Externe Browseraktionen gesperrt.',403);
    const r=await db.prepare(`UPDATE agent_runs SET status='rejected',summary='Abgelehnt.',updated_at=? WHERE id=? AND status='awaiting_approval'`).bind(new Date().toISOString(),String(body.runId)).run();return r.meta.changes?json({status:'rejected'}):fail('Nicht mehr offen.',409);
  }
  if(p==='/api/workflows'&&m==='POST'&&(!limit(env)||!env.AI))return fail('Kein freigegebenes KI-Kontingent für Hintergrundläufe.',503);
  if(legacyPaths.test(p))return legacy.fetch(request,env);
  return fail('Nicht gefunden.',404);
}
export async function due(env){
  if(!env.DB||!limit(env)||!env.AI)return;
  const db=env.DB,now=new Date().toISOString();
  const rows=await db.prepare('SELECT * FROM schedules WHERE enabled=1 AND next_run_at<=? ORDER BY next_run_at LIMIT 5').bind(now).all();
  for(const row of rows.results){
    const next=new Date(Date.parse(now)+Math.max(5,row.interval_minutes)*60000).toISOString();
    const claim=await db.prepare('UPDATE schedules SET next_run_at=?,last_run_at=?,updated_at=? WHERE id=? AND enabled=1 AND next_run_at=?').bind(next,now,now,row.id,row.next_run_at).run();
    if(!claim.meta.changes)continue;
    let summary,status,answer;
    try{const r=await respond(budget(env),row.task,'',true);summary=r.verification.note;status='needs_review';answer=r.answer;}
    catch{summary='Zeitplan konnte nicht ausgeführt werden.';status='failed';answer=null;}
    await db.prepare(`INSERT INTO agent_runs(id,task,plan_json,status,summary,result_json,created_at,updated_at) VALUES(?,?,'{}',?,?,?,?,?)`).bind(crypto.randomUUID(),row.task,status,summary,JSON.stringify({answer}),now,now).run();
  }
}
export default {async fetch(request,env){try{return await route(request,env);}catch(e){return e instanceof SyntaxError?fail('Ungültige Eingabe.'):fail('NEXUS konnte die Anfrage nicht abschließen. D1 und ORBIT-Migration prüfen.',500);}},scheduled(_,env,ctx){ctx.waitUntil(due(env));}};
export class NEXUSWorkflow extends WorkflowEntrypoint{
  async run(event,step){return step.do('ORBIT Analyse',{timeout:'5 minutes',retries:{limit:0,delay:'1 second'}},async()=>{
    const {runId,task}=event.payload,db=this.env.DB;
    if(!runId||!task)throw Error('Auftrag fehlt.');
    const claim=await db.prepare("UPDATE agent_runs SET status='running',updated_at=? WHERE id=? AND status='queued'").bind(new Date().toISOString(),runId).run();
    if(!claim.meta.changes)throw Error('Lauf bereits gestartet oder abgebrochen.');
    try{const r=await respond(budget(this.env),task,'',true);
      await db.prepare("UPDATE agent_runs SET status='needs_review',summary=?,result_json=?,updated_at=? WHERE id=?").bind(r.verification.note,JSON.stringify({answer:r.answer,agents:r.agents}),new Date().toISOString(),runId).run();return {executionStatus:'needs_review',answer:r.answer,agents:r.agents};
    }catch(e){await db.prepare("UPDATE agent_runs SET status='failed',summary='Hintergrundauftrag fehlgeschlagen.',updated_at=? WHERE id=?").bind(new Date().toISOString(),runId).run();throw e;}
  });}
}
