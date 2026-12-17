const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const storage={meta:new Map(),pending:new Map()},session=new Map();
let server={people:[{id:'a',name:'Aluno Exemplo',cpf:'12345678901',face:[0.2],email:'privado@example.test',photo:'private-photo'}],logs:[]},rev=1,online=true,authenticated=true,failAfterCommit=false;
function fresh(){
 const els={},el=id=>els[id]??={innerHTML:'',textContent:'',value:'',hidden:true,setAttribute(){},focus(){},classList:{toggle(){}}};
 const crypto=require('crypto').webcrypto;
 const c={console,location:{pathname:'/',hostname:'localhost'},document:{getElementById:el,hidden:false,body:{classList:{toggle(){}}}},window:{scrollTo(){},crypto},navigator:{},localStorage:{getItem(){return null},setItem(){}},sessionStorage:{getItem(k){return session.get(k)||null},setItem(k,v){session.set(k,v)},removeItem(k){session.delete(k)}},crypto,TextEncoder,TextDecoder,btoa,atob,confirm:()=>true,setTimeout(){return 1},clearTimeout(){}};
 vm.createContext(c);
 for(const f of ['importar.js','alunos.js','cloud.js','offline.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8').replace("try{if(!githubLanding())resumeNavigation()}catch(e){msg('Abra pelo HTTPS em um Safari com armazenamento e criptografia disponíveis.')}",""),c);
 c.mockStore=async(store,mode,fn)=>{
  const map=storage[store];return fn({get:k=>map.get(k),put:(v,k)=>{map.set(k??v.id,v)},add:(v,k)=>{const id=k??v.id;if(map.has(id))throw Error('exists');map.set(id,v)},getAll:()=>Array.from(map.values()),delete:k=>{map.delete(k)}})
 };
 c.clearSynced=async entries=>entries.forEach(e=>storage.pending.delete(e.id));
 const networkError=()=>Object.assign(Error('offline'),{network:true});
 c.auth=async()=>{if(!online)throw networkError();return {authenticated,vaultKey:authenticated?'key':null}};
 c.read=async()=>{if(!online)throw networkError();if(!authenticated)throw Object.assign(Error('expired'),{status:401});return {envelope:JSON.stringify(server),revision:String(rev)}};
 c.write=async(method,body,expected)=>{if(!online)throw networkError();if(expected!==String(rev))throw Object.assign(Error('conflict'),{status:409});server=JSON.parse(body);rev++;if(failAfterCommit){failAfterCommit=false;throw networkError()}return {revision:String(rev)}};
 const run=s=>vm.runInContext(s,c);
 run("offlineStore=mockStore;clearSyncedEntries=clearSynced;prepareOfflineShell=async()=>true;authJSON=auth;readCentral=read;apiBase=async(method,...args)=>method==='GET'?read():write(method,...args);openSnapshot=async envelope=>({salt:[],key:{},data:JSON.parse(envelope)});encryptSnapshot=async data=>JSON.stringify(data);decryptSnapshot=async envelope=>JSON.parse(envelope);academyClock=()=>({day:'2026-12-16',time:'07:00'});");
 return {run,el,c}
}
(async()=>{
 let t=fresh();
 await t.run("cloudLogin(false,'home')");
 assert.equal((t.el('app').innerHTML.match(/<button /g)||[]).length,2);
 assert.match(t.el('app').innerHTML,/>Registrar presença<\/button>/);assert.match(t.el('app').innerHTML,/>Painel do professor<\/button>/);
 assert.doesNotMatch(t.el('app').innerHTML,/Testar sem cadastro|Abrir terminal offline/);
 t.run('timedFetch=async()=>({ok:true})');await t.run('registerPresence()');assert.equal(t.c.location.href,'/terminal');
 t.c.location.href='/';t.c.navigator.onLine=false;await t.run('registerPresence()');assert.equal(t.run('mode'),'login');assert.match(t.el('msg').textContent,/modo offline não preparado/);assert.equal(t.c.location.href,'/');
 t.c.navigator.onLine=true;
 await t.run("cloudLogin(true,'admin')");await t.run('prepareOfflineTerminal()');
 assert.equal(t.run('offlinePrepared'),true);assert.equal(t.run('offlineReopen'),true);
 assert.equal(storage.meta.get('key').extractable,false);assert.ok(!JSON.stringify(storage.meta.get('roster')).includes('12345678901'));
 const roster=await t.run('readOfflineRoster()');assert.equal(roster.people[0].name,'Aluno');assert.equal(roster.people[0].email,undefined);assert.equal(roster.people[0].photo,undefined);
 // One public presence action also opens the prepared local terminal if the service fails.
 await t.run("cloudLogin(false,'home')");t.c.navigator.onLine=true;t.run("timedFetch=async()=>{throw Error('offline')}");
 await t.run('registerPresence()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('offlineOnly'),true);
 await t.run("cloudLogin(true,'admin')");
 t.run('terminal();continuousCamera=true');online=false;
 await t.run("check(db.people[0],'Facial')");assert.equal(storage.pending.size,1);assert.match(t.el('status').textContent,/aguardando sincronização/);assert.equal(server.logs.length,0);assert.ok(!JSON.stringify([...storage.pending.values()]).includes('2026-12-16'));
 await t.run("check(db.people[0],'CPF')");assert.equal(storage.pending.size,1);
 await assert.rejects(t.run('flushOfflineQueue()'));assert.equal(storage.pending.size,1);
 // A failed connection must not block the active kiosk, stop the camera or erase a queued mark.
 t.c.navigator.onLine=false;
 await t.run('login()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('continuousCamera'),true);assert.equal(t.run('db.logs.length'),1);assert.equal(storage.pending.size,1);assert.match(t.el('msg').textContent,/Continue registrando/);
 t.c.navigator.onLine=true; // Wi-Fi connected, but service unreachable.
 await t.run('login()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('continuousCamera'),true);assert.equal(t.run('busy'),false);assert.equal(storage.pending.size,1);

 session.clear();t=fresh();await t.run('resumeNavigation()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('offlineOnly'),true);assert.equal(t.run('db.logs.length'),1);assert.equal(t.el('tatameLogo').disabled,true);
 t.run("academyClock=()=>({day:'2026-12-16',time:'19:00'});continuousCamera=true");await t.run("check(db.people[0],'CPF')");assert.equal(storage.pending.size,2);
 online=true;authenticated=false;await t.run('flushOfflineQueue()');assert.equal(storage.pending.size,2);
 authenticated=true;failAfterCommit=true;await assert.rejects(t.run('flushOfflineQueue()'));assert.equal(storage.pending.size,2);assert.equal(server.logs.length,2);
 await t.run('flushOfflineQueue()');assert.equal(storage.pending.size,0);assert.equal(server.logs.length,2);assert.equal(t.run('offlineOnly'),false);assert.equal(t.run('mode'),'pin');
 // A reopened offline kiosk also stays accessible when the professor button is pressed.
 online=false;session.clear();t=fresh();await t.run('resumeNavigation()');assert.equal(t.run('offlineOnly'),true);
 t.c.navigator.onLine=false;await t.run('login()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('offlineOnly'),true);
 // Explicit admin logout clears local privilege; the recovery page offers the kiosk.
 online=true;await t.run("cloudLogin(true,'admin')");assert.equal(t.run('mode'),'admin');
 online=false;t.c.navigator.onLine=false;await t.run('teacherLogout()');assert.equal(t.run('mode'),'login');assert.equal(t.run('db'),null);assert.equal(t.run('cloudReady'),false);assert.equal(t.run('readNavigation()'),null);assert.match(t.el('app').innerHTML,/Voltar ao terminal offline/);
 await t.run('openOfflineFromError()');assert.equal(t.run('mode'),'pin');assert.equal(t.run('offlineOnly'),true);
 online=true;t.c.navigator.onLine=true;await t.run('login()');assert.equal(t.run('mode'),'login');assert.equal(t.run('cloudReady'),false);assert.match(t.el('app').innerHTML,/Painel do professor/);
 console.log('PASS: saída do terminal offline, conexão instável, retorno ao terminal após sair do painel e saída online.');
 console.log('PASS: criptografia, dados mínimos, fila durável simulada, reabertura offline, dois treinos, login expirado, falha após commit e sincronização idempotente.');
})().catch(e=>{console.error(e);process.exitCode=1})
