import {future} from '../public/future.js';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const query=`SELECT d.*,CASE WHEN d.source_id IS NOT NULL AND (m.id IS NULL OR m.updated_at<>d.source_at) THEN 1 ELSE 0 END AS stale FROM orbit_decisions d LEFT JOIN memory_facts m ON d.source_id=m.id`;
const conflict='Der Stand hat sich geändert. Bitte neu laden und vor der Übernahme vergleichen.';
export const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
function validDay(day){return typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;}
// The caller has already authenticated the private instance owner.
export async function orbitApi(request,db){
  const {pathname}=new URL(request.url), {method}=request;
  const now=new Date().toISOString();
  const data=method==='GET'?{}:await request.json().catch(()=>null);
  if(!data||typeof data!=='object')return fail('Ungültige Eingabe.');
  if(pathname==='/api/memory'&&method==='GET'){
    const rows=await db.prepare('SELECT id,fact,category,created_at,updated_at FROM memory_facts ORDER BY updated_at DESC LIMIT 100').all();
    return json({facts:rows.results});
  }
  if(pathname.startsWith('/api/memory/')&&method==='PATCH'){
    const id=pathname.split('/').pop(),{fact,updated_at}=data;
    if(!uuid.test(id)||typeof fact!=='string'||!fact.trim()||fact.length>1000||!Number.isFinite(Date.parse(updated_at)))return fail('Fakt oder Stand ungültig.');
    const stamp=new Date(Math.max(Date.now(),Date.parse(updated_at)+1)).toISOString();
    const change=await db.prepare('UPDATE memory_facts SET fact=?,updated_at=? WHERE id=? AND updated_at=?').bind(fact.trim(),stamp,id,updated_at).run();
    return change.meta.changes?json({ok:true}):fail(conflict,409);
  }
  const match=pathname.match(/^\/api\/decisions(?:\/([a-f0-9-]+)(\/outcome)?)?$/i);
  if(!match)return fail('Nicht gefunden.',404);
  const [,key,outcomeRoute]=match;
  if(method==='GET'&&!outcomeRoute){
    const rows=key?await db.prepare(`${query} WHERE d.id=? ORDER BY revision DESC`).bind(key).all():await db.prepare(`${query} WHERE d.revision=(SELECT MAX(p.revision) FROM orbit_decisions p WHERE p.id=d.id) ORDER BY d.created_at DESC LIMIT 100`).all();
    return json({decisions:rows.results.map(row=>({...row,snapshot:JSON.parse(row.snapshot),stale:!!row.stale}))});
  }
  if(method!=='POST')return fail('Methode nicht unterstützt.',405);
  if(key&&outcomeRoute){
    const {outcome,revision}=data;
    if(typeof outcome!=='string'||!outcome.trim()||outcome.length>1200||!Number.isSafeInteger(revision))return fail('Ergebnis oder Version fehlt.');
    const saved=await db.prepare(`UPDATE orbit_decisions SET outcome=?,outcome_at=? WHERE id=? AND revision=? AND outcome IS NULL AND revision=(SELECT MAX(revision) FROM orbit_decisions WHERE id=?)`).bind(outcome.trim(),now,key,revision,key).run();
    return saved.meta.changes?json({ok:true}):fail(conflict,409);
  }
  if(key)return fail('Unbekannte Aktion.',404);
  const {id,requestId,revision,selected,input,source=null,reviewOn=null}=data;
  if(!uuid.test(id)||!uuid.test(requestId)||!Number.isSafeInteger(revision)||revision<0||revision>100000)return fail('Plan-ID oder Version ungültig.');
  if(source!==null&&(!uuid.test(source.id)||typeof source.updated_at!=='string'))return fail('Ungültige Quelle.');
  if(reviewOn!==null&&!validDay(reviewOn))return fail('Ungültiges Prüfdatum.');
  let analysis;
  try{analysis=future(input);}catch{return fail('Bitte Eingaben und beide Wege prüfen.');}
  if(!analysis.options.some(o=>o.id===selected&&o.fits))return fail('Bitte einen zulässigen Weg wählen.');
  const payload=JSON.stringify(analysis),sid=source?.id??null,stamp=source?.updated_at??null;
  // Atomic compare-and-append prevents lost updates, including concurrent changes to linked memory.
  const saved=await db.prepare(`INSERT INTO orbit_decisions(id,revision,request_id,snapshot,selected,source_id,source_at,review_on,created_at)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT IFNULL(MAX(revision),0) FROM orbit_decisions WHERE id=?)=?
    AND NOT EXISTS(SELECT 1 FROM orbit_decisions WHERE id=? AND outcome IS NOT NULL)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM memory_facts WHERE id=? AND updated_at=?)) ON CONFLICT DO NOTHING`)
    .bind(id,revision+1,requestId,payload,selected,sid,stamp,reviewOn,now,id,revision,id,sid,sid,stamp).run();
  if(!saved.meta.changes){
    const prior=await db.prepare('SELECT * FROM orbit_decisions WHERE request_id=?').bind(requestId).first();
    if(!prior||prior.id!==id||prior.revision!==revision+1||prior.snapshot!==payload||prior.selected!==selected||prior.source_id!==sid||prior.source_at!==stamp||prior.review_on!==reviewOn)return fail(conflict,409);
    return json({id,revision:prior.revision,replayed:true});
  }
  return json({id,revision:revision+1},201);
}
