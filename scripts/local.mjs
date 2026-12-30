import {randomUUID} from 'node:crypto';
import {existsSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
if(!existsSync('.dev.vars')){
  const term=createInterface({input:process.stdin,output:new Writable({write(_s,_enc,cb){cb();}}),terminal:true});
  process.stdout.write('Lokale PIN wählen (6–32 Ziffern, unsichtbar): ');
  const pin=await term.question('');term.close();process.stdout.write('\n');
  if(!/^\d{6,32}$/.test(pin))throw Error('6 bis 32 Ziffern verwenden.');
  writeFileSync('.dev.vars',`NEXUS_LOGIN_PIN="${pin}"\nNEXUS_SESSION_SECRET="${randomUUID()}${randomUUID()}"\n`,{flag:'wx',mode:0o600});
}
for(const script of ['db:init:local','dev']){
  const child=spawnSync(process.execPath,[process.env.npm_execpath,'run',script],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
  if(child.status!==0)process.exit(child.status??1);
}
