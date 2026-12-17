'use strict';
// Device-scoped, encrypted attendance queue. No teacher credentials or complete student files are stored.
const offlineLifetime=7*24*60*60*1000;
let offlineOnly=false,offlinePrepared=false,offlineReopen=false,offlinePending=[],offlineKey=null,offlineDbPromise=null,offlineFlushPromise=null,offlineCacheAt=0,offlineExpiresAt=0,offlineCacheRevision=null,offlineMessage='';
function offlineDb(){
 if(offlineDbPromise)return offlineDbPromise;
 offlineDbPromise=new Promise((ok,no)=>{
  if(!window.indexedDB){no(Error('Este navegador não oferece armazenamento offline.'));return}
  const request=indexedDB.open('tatame-terminal-v1',1);
  request.onupgradeneeded=()=>{const d=request.result;if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta');if(!d.objectStoreNames.contains('pending'))d.createObjectStore('pending',{keyPath:'id'})};
  request.onsuccess=()=>{const d=request.result;d.onversionchange=()=>{d.close();offlineDbPromise=null};ok(d)};
  request.onerror=()=>no(request.error||Error('Armazenamento offline indisponível.'));
  request.onblocked=()=>no(Error('Feche outras abas do Tatame e tente novamente.'));
 }).catch(e=>{offlineDbPromise=null;throw e});
 return offlineDbPromise
}
async function offlineStore(store,mode,fn){
 const d=await offlineDb();
 return new Promise((ok,no)=>{let tx,r;try{tx=d.transaction(store,mode);r=fn(tx.objectStore(store))}catch(e){no(e);return}
  let result; if(r)r.onsuccess=()=>{result=r.result};
  tx.oncomplete=()=>ok(result);tx.onerror=()=>no(tx.error||Error('Não foi possível gravar os dados no aparelho.'));tx.onabort=()=>no(tx.error||Error('Gravação local interrompida.'));
 })
}
async function getOfflineKey(create=false){
 if(offlineKey)return offlineKey;
 let existing=await offlineStore('meta','readonly',s=>s.get('key'));
 if(!existing&&create){
  const pending=await offlineStore('pending','readonly',s=>s.getAll());if(pending&&pending.length)throw Error('A chave local das presenças pendentes não está disponível. Nenhum registro foi apagado.');
  const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  try{await offlineStore('meta','readwrite',s=>s.add(candidate,'key'))}catch(e){}
  existing=await offlineStore('meta','readonly',s=>s.get('key'));
 }
 if(existing)offlineKey=existing;
 return existing||null
}
async function sealOffline(data,k){
 const iv=rand(12),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes(JSON.stringify(data)));
 return {iv:Array.from(iv),cipher:packCipher(cipher)}
}
async function openOffline(record,k){
 return JSON.parse(decodeBytes(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(record.iv)},k,unpackCipher(record.cipher))))
}
async function readOfflineRoster(){
 const k=await getOfflineKey(false);if(!k)return null;
 const sealed=await offlineStore('meta','readonly',s=>s.get('roster'));return sealed?openOffline(sealed,k):null
}
async function loadOfflinePending(){
 const records=await offlineStore('pending','readonly',s=>s.getAll());
 const k=await getOfflineKey(false);if(!k){if(records&&records.length)throw Error('A chave das presenças pendentes está indisponível.');offlinePending=[];return []}
 offlinePending=await Promise.all((records||[]).map(async r=>({id:r.id,mark:await openOffline(r,k)})));
 return offlinePending
}
function minimalRoster(data){
 const today=date();
 return {people:data.people.map(p=>({id:p.id,name:String(p.name||'Aluno').split(' ')[0],cpf:String(p.cpf||''),face:Array.isArray(p.face)?p.face:null})),
 logs:normalizeAttendance(data.logs.filter(l=>l.day===today))}
}
async function cacheOfflineRoster(data,reopen=offlineReopen,force=false){
 if(!offlinePrepared&&!force)return;
 if(!force&&offlineCacheRevision===cloudRevision&&Date.now()-offlineCacheAt<30*60*1000)return;
 const k=await getOfflineKey(true);if(!k)throw Error('Não foi possível proteger o armazenamento local.');
 const payload=Object.assign(minimalRoster(data),{expiresAt:Date.now()+offlineLifetime,reopen:!!reopen});
 const sealed=await sealOffline(payload,k);
 await offlineStore('meta','readwrite',s=>s.put(sealed,'roster'));
 // Re-read and decrypt to verify that the key and roster survive storage.
 const check=await readOfflineRoster();if(!check||!Array.isArray(check.people))throw Error('Falha ao conferir a cópia offline.');
 offlinePrepared=true;offlineReopen=!!check.reopen;offlineExpiresAt=check.expiresAt;offlineCacheAt=Date.now();offlineCacheRevision=cloudRevision
}
async function initializeOfflineState(){
 try{
  const roster=await readOfflineRoster();offlinePrepared=!!(roster&&roster.expiresAt>Date.now());offlineReopen=!!(offlinePrepared&&roster.reopen);offlineExpiresAt=offlinePrepared?roster.expiresAt:0;
  await loadOfflinePending();
 }catch(e){offlinePrepared=false;offlineReopen=false;offlineMessage='Armazenamento local indisponível. Verifique este aparelho.'}
}
function offlineStatusMarkup(){return '<div id="offlineTerminalStatus" class="offline-terminal-status" role="status"></div>'}
function renderOfflineStatus(){
 const node=$('offlineTerminalStatus');if(!node)return;
 const n=offlinePending.length;
 const label=offlineOnly?'Modo offline':offlinePrepared?'Modo offline preparado':'Modo offline não ativado';
 const detail=offlineMessage||(n?'Aguardando conexão com a base central.':offlinePrepared?(offlineReopen?'Este aparelho pode reabrir o terminal sem internet.':'Offline disponível somente enquanto o terminal estiver aberto.'):'Professor: prepare este aparelho em Importação e exportação.');
 node.innerHTML='<strong>'+esc(label)+'</strong>'+(n?'<p><b>'+n+'</b> presença(s) pendente(s) de sincronização</p>':'')+'<p>'+esc(detail)+'</p>'+((n||offlineOnly)?button('Sincronizar agora','requestOfflineSync()'):'')+((offlineOnly)?button('Acesso do professor','login()'):'');
 node.className='offline-terminal-status'+(n||offlineOnly?' pending-offline':'')
}
async function prepareOfflineShell(){
 if(!navigator.serviceWorker||!window.caches)return false;
 try{
  await navigator.serviceWorker.register('./sw.js');
  const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Preparação demorou mais que o esperado.')),25000))]);
  if(!ready.active)return false;
  if(navigator.storage&&navigator.storage.persist)try{await navigator.storage.persist()}catch(e){}
  return true
 }catch(e){return false}
}
function prepareOfflineTerminal(){return run(async()=>{
 if(!cloudReady||demoMode||!panelModes.includes(mode))return msg('Entre no painel do professor pela internet para preparar este aparelho.');
 if(!confirm('Autorizar este aparelho a registrar presenças sem internet por até 7 dias? Uma cópia criptografada de identificação e facial ficará neste dispositivo. Use apenas um aparelho autorizado.'))return;
 msg('Preparando reconhecimento e armazenamento offline. Aguarde…');
 const auth=await authJSON('/api/auth/me');if(!auth.authenticated)throw Error('Entre novamente como professor para autorizar o modo offline.');
 const current=await readCentral(),data=await decryptSnapshot(current.envelope,key);adoptCloud(current.envelope,current.revision,data);
 const reopen=await prepareOfflineShell();await cacheOfflineRoster(data,reopen,true);await loadOfflinePending();
 await auditClient('offline_ativado');
 msg(reopen?'Pronto! Este aparelho pode reabrir o terminal offline. Abra o terminal e mantenha os dados do navegador.':'Modo offline preparado para a tela aberta. Este navegador não conseguiu preparar a reabertura sem internet.');
})}
function disableOfflineTerminal(){return run(async()=>{
 if(!cloudReady||!panelModes.includes(mode))return;
 if(!confirm('Desativar o modo offline neste aparelho? As presenças pendentes serão mantidas até sincronizar.'))return;
 await offlineStore('meta','readwrite',s=>s.delete('roster'));offlinePrepared=false;offlineReopen=false;offlineCacheAt=0;offlineExpiresAt=0;offlineCacheRevision=null;
 await auditClient('offline_desativado');
 msg('Modo offline desativado neste aparelho. Presenças pendentes preservadas.');
})}
async function reopenOfflineTerminal(state){
 try{
  const roster=await readOfflineRoster();if(!roster||!roster.reopen||roster.expiresAt<=Date.now())return false;
  await loadOfflinePending();offlineOnly=true;offlinePrepared=true;offlineReopen=true;offlineExpiresAt=roster.expiresAt;offlineMessage='';
  cloudReady=false;cloudRevision=null;key=null;salt=null;raw=null;cloudVaultKey=null;demoMode=false;
  db={people:roster.people,logs:normalizeAttendance(roster.logs.concat(offlinePending.map(r=>r.mark)))};
  openAuthorizedView('terminal',state&&state.destination==='terminal'?state:{destination:'terminal',camera:false});startSync();return true
 }catch(e){return false}
}
async function openOfflineFromError(){if(!await reopenOfflineTerminal(readNavigation()))msg('Modo offline ainda não preparado ou autorização vencida. Reconecte à internet.') }
async function queueOfflinePresence(mark){
 if(offlineExpiresAt<=Date.now())throw Error('A autorização offline expirou. Reconecte e prepare este aparelho novamente.');
 const k=await getOfflineKey(false);if(!k)throw Error('Cópia offline indisponível. Prepare este aparelho novamente pela internet.');
 const saved=Object.assign({id:Array.from(rand(16)).join('-')},await sealOffline(mark,k));
 await offlineStore('pending','readwrite',s=>s.add(saved));
 offlinePending.push({id:saved.id,mark});
 db=Object.assign({},db,{logs:normalizeAttendance(db.logs.concat(mark))});
 offlineMessage='';renderOfflineStatus();requestOfflineSync();return true
}
function mergeQueuedMarks(base,entries){
 const people=new Set(base.people.map(p=>p.id)),accepted=entries.filter(e=>people.has(e.mark.id)),unknown=entries.length-accepted.length;
 const logs=normalizeAttendance(base.logs.concat(accepted.map(e=>e.mark)));
 const oldKeys=new Set(rawAttendance(base.logs).map(markKey)),changed=accepted.some(e=>!oldKeys.has(markKey(e.mark)));
 return {next:{people:base.people,logs},accepted,unknown,changed}
}
async function clearSyncedEntries(entries){
 if(!entries.length)return;
 const d=await offlineDb();
 await new Promise((ok,no)=>{const tx=d.transaction('pending','readwrite'),store=tx.objectStore('pending');
  entries.forEach(e=>store.delete(e.id));tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)});
}
function attachPending(data){return Object.assign({},data,{logs:normalizeAttendance(data.logs.concat(offlinePending.filter(e=>data.people.some(p=>p.id===e.mark.id)).map(e=>e.mark)))})}
function requestOfflineSync(){clearSyncTimer();syncTimer=setTimeout(syncLoop,300)}
async function flushOfflineQueue(){
 if(offlineFlushPromise)return offlineFlushPromise;
 offlineFlushPromise=(async()=>{
  await loadOfflinePending();
  if(!offlinePending.length&&!offlineOnly)return;
  const auth=await authJSON('/api/auth/me');
  if(!auth.authenticated||!auth.vaultKey){offlineMessage='Conecte-se como professor para sincronizar as presenças pendentes.';renderOfflineStatus();return}
  for(let attempt=0;attempt<4;attempt++){
   const current=await readCentral(),opened=await openSnapshot(current.envelope,auth.vaultKey),batch=offlinePending.slice();
   const merged=mergeQueuedMarks(opened.data,batch);
   let envelope=current.envelope,revision=current.revision;
   if(merged.changed){
    envelope=await encryptSnapshot(merged.next,opened.key,opened.salt);
    try{const result=await apiBase('PUT',envelope,revision);revision=result.revision}catch(e){if(e.status===409)continue;throw e}
   }
   await clearSyncedEntries(merged.accepted);await loadOfflinePending();
   key=opened.key;salt=opened.salt;cloudVaultKey=auth.vaultKey;offlineOnly=false;
   adoptCloud(envelope,revision,attachPending(merged.next));
   let cacheWarning='';if(offlinePrepared)try{await cacheOfflineRoster(merged.next)}catch(e){cacheWarning='Sincronizado, mas a cópia offline não pôde ser atualizada.'}
   offlineMessage=merged.unknown?'Há presenças pendentes de alunos que não estão mais na base. Solicite revisão do professor.':cacheWarning;
   renderOfflineStatus();return
  }
  throw Error('Muitos aparelhos sincronizando. Tentaremos novamente.')
 })().catch(e=>{offlineMessage='Sem conexão com a base central · as presenças pendentes permanecem no aparelho.';renderOfflineStatus();throw e}).finally(()=>{offlineFlushPromise=null});
 return offlineFlushPromise
}
