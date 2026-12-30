// Same pure function in the browser and in the Worker. Monetary units: Rappen.
export function future(input) {
  function text(s, max, required=false) {
    if (typeof s!=='string'||s.length>max||(required&&!s.trim())) throw Error(`Bitte Text mit ${required?1:0} bis ${max} Zeichen eingeben.`);
    return s.trim();
  }
  function number(n,min=0,max=10080) {
    if(!Number.isSafeInteger(n)||n<min||n>max) throw Error(`Ganze Zahl von ${min} bis ${max} erforderlich.`);
    return n;
  }
  const goal=text(input.goal,900,true), minutes=number(input.minutes), check=number(input.check,0,1440);
  const preference=input.preference;
  const limit=input.limit==null?null:number(input.limit,0,100000000);
  if(!['A','B',''].includes(preference)||!Array.isArray(input.paths)||input.paths.length!==2) throw Error('Zwei Wege und gültige Präferenz erforderlich.');
  const paths=input.paths.map(p=>({name:text(p.name,160,true),work:number(p.work,1),step:text(p.step??'',280),cost:limit===null?null:number(p.cost,0,100000000)}));
  if(paths[0].name.toLowerCase()===paths[1].name.toLowerCase()) throw Error('Bitte zwei unterschiedliche Wege beschreiben.');
  const options=paths.map((p,i)=>{
    const total=p.work+check, missing=Math.max(0,total-minutes), over=limit===null?0:Math.max(0,p.cost-limit);
    return {...p,id:'AB'[i],total,missing,over,fits:!missing&&!over};
  });
  const fits=options.filter(x=>x.fits);
  const pick=fits.length===1?fits[0]:fits.find(x=>x.id===preference);
  const thresholds=[...new Set(options.filter(x=>!x.over).map(x=>x.total))].sort((a,b)=>a-b);
  const reason=!fits.length?'Kein vollständiger Weg passt. Prüfe Zeit oder Kosten.':fits.length===1?`Nur ${pick.id} erfüllt die Grenzen einschließlich Abnahme.`:pick?`Beide Wege passen. Deine Präferenz entscheidet für ${pick.id}.`:'Beide passen. Ohne Präferenz bleibt die Wahl offen.';
  const snapshot={goal,minutes,check,preference,paths,limit,assumption:text(input.assumption??'',360),test:text(input.test??'',360),delay:text(input.delay??'',360)};
  return {snapshot,options,thresholds,recommended:pick?.id??null,reason};
}
export function difference(before,after){
  if(!before)return '';
  const changes=[];
  for(const [k,label] of Object.entries({minutes:'Zeit (Min.)',check:'Abnahme (Min.)',preference:'Präferenz',limit:'Budget (Rp.)'})){
    const a=before.snapshot[k],b=after.snapshot[k];
    if(a!==b)changes.push(`${label}: ${a??'offen'} → ${b??'offen'}.`);
  }
  after.options.forEach((p,i)=>{
    const old=before.options[i];
    const label=p.fits===old.fits?(p.fits?'bleibt möglich':'passt weiterhin nicht'):p.fits?'jetzt möglich':'nicht mehr möglich';
    changes.push(`${p.id} ${label} (${p.total} Min.).`);
  });
  if(before.recommended!==after.recommended)changes.push(`Favorit: ${before.recommended??'offen'} → ${after.recommended??'offen'}.`);
  return changes.join(' ');
}
