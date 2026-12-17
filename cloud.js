'use strict';
// Shared encrypted snapshot; only the signed-in site owner can read or write it.
let cloudRevision=null,cloudReady=false,syncTimer=null,syncing=false;
const siteURL='https://evolution-team-presenca-free.guilherme-becel.workers.dev/';
async function timedFetch(path,options){
 const controller=typeof AbortController==='undefined'?null:new AbortController();
 let timer;
 try{return await Promise.race([fetch(path,Object.assign({},options,controller?{signal:controller.signal}:{})),new Promise((_,reject)=>{timer=setTimeout(()=>{if(controller)controller.abort();reject(Error('Tempo de conexão esgotado.'))},10000)})])}
 catch(e){const err=Error('Sem conexão com o serviço. Verifique a internet.');err.network=true;throw err}
 finally{clearTimeout(timer)}
}
async function apiBase(method,envelope,revision,action,subject){
 const options={method,credentials:'same-origin',cache:'no-store',headers:{'X-Tatame-Request':'central-v1'}};
 if(method==='PUT'){options.headers['Content-Type']='application/json';options.headers['X-Tatame-Revision']=revision||'new';if(action)options.headers['X-Tatame-Action']=action;if(typeof subject==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(subject))options.headers['X-Tatame-Subject']=subject;options.body=envelope}
 let r;
 r=await timedFetch('/api/base',options);
 let result;try{result=await r.json()}catch(e){const err=Error('Não foi possível acessar a base central.');err.status=r.status;throw err}
 if(!r.ok){const err=Error(result.error||'Falha na comunicação com a base central.');err.status=r.status;throw err}
 return result
}
async function encryptSnapshot(next,k,s){
 const iv=rand(12),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes(JSON.stringify(next)));
 return JSON.stringify({salt:s,iv:arr(iv),data:packCipher(data)})
}
async function decryptSnapshot(envelope,k){
 const o=JSON.parse(envelope),d=JSON.parse(decodeBytes(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(o.iv)},k,unpackCipher(o.data))));
 if(!Array.isArray(d.people)||!Array.isArray(d.logs))throw Error('Base inválida.');
 d.people.forEach(p=>{delete p.pin});d.logs=normalizeAttendance(d.logs);return d
}
async function openSnapshot(envelope,p){
 const salt=JSON.parse(envelope).salt,key=await derive(p,salt),data=await decryptSnapshot(envelope,key);
 return {salt,key,data}
}
function cacheSnapshot(envelope){try{localStorage.setItem(slot+'.central-cache',envelope)}catch(e){/* Cloud is authoritative; cache is optional. */}}
function adoptCloud(envelope,revision,data){raw=envelope;cloudRevision=revision;db=data;cacheSnapshot(envelope);cloudReady=true;cloudStatus('Base central conectada')}
function cloudStatus(s){const node=$('cloudStatus');if(node)node.textContent=s}
function protectedLocal(){try{return store()}catch(e){return null}}
async function readCentral(){
 const current=await apiBase('GET');
 if(!current.envelope||!current.revision)throw Error('Base central ainda não configurada.');
 return current
}
function clearSyncTimer(){clearTimeout(syncTimer);syncTimer=null}
function startSync(){clearSyncTimer();if((!cloudReady&&!offlineOnly))return;syncTimer=setTimeout(syncLoop,12000)}
async function syncLoop(){
 if((!cloudReady&&!offlineOnly))return;
 if(!busy&&!syncing&&['pin','admin'].includes(mode)&&!entry&&!document.hidden){
  syncing=true;
  try{
   if(offlineOnly||offlinePending.length)await flushOfflineQueue();
   else if(cloudReady){
    const current=await readCentral();
    if(current.revision!==cloudRevision&&!busy&&['pin','admin'].includes(mode)&&!entry){
     const data=await decryptSnapshot(current.envelope,key);
     if(!busy&&['pin','admin'].includes(mode)&&!entry){adoptCloud(current.envelope,current.revision,offlinePrepared?attachPending(data):data);if(offlinePrepared)await cacheOfflineRoster(data);if(mode==='admin')admin();}
    }else if(offlinePrepared&&Date.now()-offlineCacheAt>30*60*1000){
     const data=await decryptSnapshot(current.envelope,key);await cacheOfflineRoster(data)
    }
    offlineMessage='';renderOfflineStatus();
   }
  }catch(e){cloudStatus(offlinePrepared||offlineOnly?'Conexão instável · presenças ficam no aparelho':'Conexão instável · novas presenças exigem internet');if(offlinePrepared||offlineOnly){offlineMessage='Conexão indisponível · aguardando sincronização.';renderOfflineStatus()}}
  finally{syncing=false}
 }
 startSync()
}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b)}
// One attendance per student and session; raw marks survive historical regrouping.
function timeMinutes(t){return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t||''))?Number(t.slice(0,2))*60+Number(t.slice(3)):null}
function regularSession(day,time){
 const weekday=new Date(day+'T12:00:00Z').getUTCDay(),m=timeMinutes(time);
 if(m===null||![1,3,5].includes(weekday))return null;
 if(m>=390&&m<=510)return 'manha';
 if(m>=1140&&m<=1260)return 'noite';
 return null
}
function attendanceLabel(l){
 return l.sessionId==='manha'?'Manhã':l.sessionId==='noite'?'Noite':String(l.sessionId||'').startsWith('extra-')?'Extra · '+l.sessionId.slice(6):'Sem horário'
}
function markKey(l){return JSON.stringify([l.id,l.day,l.time||'',l.method||''])}
function rawAttendance(logs){
 const out=[],keys=new Set();
 for(const l of logs||[]){
  let marks=Array.isArray(l.markDetails)&&l.markDetails.length?l.markDetails:Array.isArray(l.importedTimes)&&l.importedTimes.length?l.importedTimes.map(t=>({time:t,method:l.method||'Importado'})):[{time:l.time||'',method:l.method||''}];
  for(const m of marks){const row={id:l.id,day:l.day,time:m.time||'',method:m.method||l.method||''},k=markKey(row);if(!keys.has(k)){keys.add(k);out.push(row)}}
 }
 return out
}
function normalizeAttendance(logs){
 const raw=rawAttendance(logs).sort((a,b)=>String(a.day).localeCompare(String(b.day))||String(a.time).localeCompare(String(b.time)));
 const extraByDay=new Map(),group=new Map();
 for(const m of raw){
  let sessionId=regularSession(m.day,m.time);
  const minute=timeMinutes(m.time);
  if(!sessionId){
   if(minute===null)sessionId='sem-horario';
   else{
    let extra=extraByDay.get(m.day);
    if(!extra||minute-extra.minute>90){extra={minute,time:m.time};extraByDay.set(m.day,extra)}
    sessionId='extra-'+extra.time;
   }
  }
  const k=JSON.stringify([m.id,m.day,sessionId]);
  let l=group.get(k);
  if(!l){l={id:m.id,day:m.day,time:m.time,method:m.method,sessionId,markDetails:[]};group.set(k,l)}
  l.markDetails.push({time:m.time,method:m.method});
  // Keep confirmed live attendance as primary over a later import, while retaining all raw marks.
  if(l.method==='Importado'&&m.method&&m.method!=='Importado'){l.method=m.method;l.time=m.time}
 }
 return Array.from(group.values())
}
function logKey(l){return JSON.stringify([l.id,l.day,l.sessionId||regularSession(l.day,l.time)||'sem-horario'])}
function countNewSessions(before,after){
 const previous=new Set(rawAttendance(before).map(markKey));
 return after.filter(l=>rawAttendance([l]).every(m=>!previous.has(markKey(m)))).length
}
function sessionAt(day,time,logs){
 const last=regularSession(day,time);
 if(last)return last;
 const minute=timeMinutes(time);if(minute===null)return 'sem-horario';
 const extras=(logs||[]).filter(l=>l.day===day&&String(l.sessionId||'').startsWith('extra-')).map(l=>l.sessionId.slice(6)).filter(t=>timeMinutes(t)!==null&&minute>=timeMinutes(t)&&minute-timeMinutes(t)<=90).sort();
 return 'extra-'+(extras[0]||time)
}
// Merge changes made in this session against a newer snapshot. Colliding edits never silently replace one another.
function mergeChanges(base,next,remote){
 const people=remote.people.slice(),byId=new Map(people.map(p=>[p.id,p])),before=new Map(base.people.map(p=>[p.id,p])),after=new Map(next.people.map(p=>[p.id,p]));
 let removed=new Set();
 for(const [id,p] of before){
  const n=after.get(id),r=byId.get(id);
  if(equal(p,n))continue;
  if(!equal(p,r))throw Error('Outro aparelho alterou este aluno. Atualize o painel antes de editar novamente.');
  if(n)people[people.findIndex(x=>x.id===id)]=n;
  else {removed.add(id);people.splice(people.findIndex(x=>x.id===id),1)}
 }
 for(const [id,p] of after)if(!before.has(id)){
  if(people.some(x=>x.id===id||(p.cpf&&x.cpf===p.cpf)||(p.sourceId&&x.sourceId===p.sourceId)))throw Error('Este aluno já foi cadastrado em outro dispositivo. Atualize o painel.');
  people.push(p)
 }
 const cpfSet=new Set(),regSet=new Set();
 for(const p of people){
  if(p.cpf){if(cpfSet.has(p.cpf))throw Error('CPF duplicado após sincronização. Atualize o painel.');cpfSet.add(p.cpf)}
  const reg=p.registrationNo||p.sourceId;if(reg){if(regSet.has(reg))throw Error('Número de cadastro duplicado. Atualize o painel.');regSet.add(reg)}
 }
 const original=rawAttendance(base.logs),nextMarks=rawAttendance(next.logs),remoteMarks=rawAttendance(remote.logs);
 const oldLogs=new Set(original.map(markKey)),logSet=new Set(remoteMarks.map(markKey));let logs=remoteMarks.slice();
 if(removed.size){if(remoteMarks.some(l=>removed.has(l.id)&&!oldLogs.has(markKey(l))))throw Error('O aluno recebeu uma presença em outro aparelho. Atualize o painel antes de excluir.');logs=logs.filter(l=>!removed.has(l.id))}
 for(const l of nextMarks)if(!oldLogs.has(markKey(l))&&!logSet.has(markKey(l))){if(!people.some(p=>p.id===l.id))throw Error('Aluno removido em outro aparelho. Atualize o painel antes de registrar.');logSet.add(markKey(l));logs.push(l)}
 return {people,logs:normalizeAttendance(logs)}
}
function auditBaseAction(previous,next){
 const before=new Map(previous.people.map(p=>[p.id,p])),after=new Map(next.people.map(p=>[p.id,p])),changes=[];
 for(const [id,p] of after){const old=before.get(id);if(!old)changes.push({action:"cadastro_criado",subject:id});else if(old!==p&&JSON.stringify(old)!==JSON.stringify(p))changes.push({action:"cadastro_editado",subject:id});}
 for(const id of before.keys())if(!after.has(id))changes.push({action:"cadastro_excluido",subject:id});
 return changes.length>1?{action:"cadastros_atualizados"}:changes[0]||{action:"presencas_atualizadas"};
}
async function auditClient(action,detail=""){
 if(!cloudReady)return;
 const result=await timedFetch("/api/audit/event",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","X-Tatame-Audit":"1"},body:JSON.stringify({action,detail})});
 if(!result.ok)throw Error("Não foi possível registrar a auditoria. Confira a conexão.");
}
async function saveCentral(next){
 if(!cloudReady)throw Error('Abra a base central antes de salvar.');
 const base=db,originalRevision=cloudRevision,action=auditBaseAction(db,next);
 let target=Object.assign({},next,{logs:normalizeAttendance(next.logs)}),revision=originalRevision;
 for(let attempt=0;attempt<4;attempt++){
  const envelope=await encryptSnapshot(target,key,salt);
  try{
   const result=await apiBase('PUT',envelope,revision,action.action,action.subject);
   adoptCloud(envelope,result.revision,target);return
  }catch(e){
   if(e.status!==409){cloudStatus('Falha na sincronização · registro não confirmado');throw e}
   const current=await readCentral(),remote=await decryptSnapshot(current.envelope,key);
   target=mergeChanges(base,next,remote);revision=current.revision
  }
 }
 throw Error('Muitos aparelhos gravando simultaneamente. Tente novamente.')
}
function readBackup(file){return new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error('Não foi possível ler o arquivo.'));reader.readAsText(file)})}
let cloudLoginState=null;
async function authJSON(path,method="GET",payload=null){
 const options={method,credentials:"same-origin",cache:"no-store",headers:{}};
 if(payload){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(payload)}
 const r=await timedFetch(path,options);
 let data;try{data=await r.json()}catch(e){const err=Error("Resposta inválida do serviço de autenticação.");err.status=r.status;throw err}
 if(!r.ok){const e=Error(data.error||"Falha na autenticação.");e.status=r.status;throw e}
 return data
}
async function teacherLogin(destination="admin"){
 return run(async()=>{
  const username=$("teacherUser").value.trim(),password=$("teacherPassword").value;
  if(!username||!password)return msg("Informe usuário e senha.");
  await authJSON("/api/auth/login","POST",{username,password,destination});
  await cloudLogin(true,destination);
 })
}
let cloudVaultKey=null;
function clearCloudSession(forget=true){
 if(forget)forgetNavigation();offlineOnly=false;resetAdminFilters();clearSyncTimer();cloudReady=false;db=null;key=null;salt=null;raw=null;cloudVaultKey=null;cloudLoginState=null;
}
function openPasswordTerminal(){location.href="/terminal";}
let presenceOpening=false;
async function registerPresence(){
 if(presenceOpening||busy||mode!=="login")return;
 presenceOpening=true;
 const destination=cloudDestination;
 try{
  let available=false;
  if(navigator.onLine!==false)try{
   const r=await timedFetch("/api/legacy/me",{method:"GET",credentials:"same-origin",cache:"no-store",headers:{"X-Tatame-Legacy":"1"}});
   available=r.ok;
  }catch(e){}
  if(mode!=="login"||cloudDestination!==destination)return;
  if(available){openPasswordTerminal();return;}
  if(!await reopenOfflineTerminal(readNavigation()))msg("Sem conexão e modo offline não preparado ou vencido. Reconecte à internet.");
 }finally{presenceOpening=false;}
}
let cloudDestination="home",cloudRestoreState=null;
async function cloudLogin(open=false,destination="home",restoreState=null){
 cloudDestination=destination;cloudRestoreState=restoreState;
 clearSyncTimer();
 entry="";view("login",'<section class="center"><h1>Verificando acesso…</h1><p>Conectando ao sistema Evolution Team.</p></section>');
 try{
  const auth=await authJSON("/api/auth/me");
  if(mode!=="login")return;
  if(destination==="terminal"&&!auth.authenticated){openPasswordTerminal();return;}
  if(!auth.authenticated||!open){
   clearCloudSession();
   let html='<section id="welcome"><div class="scene"><small>EVOLUTION TEAM</small><h1>Presença<br>no tatame</h1></div><div class="form">';
   if(destination==="home"){
    html+='<small>CONTROLE DE PRESENÇA</small><h1>Registre sua presença</h1><p>Reconhecimento facial ou CPF.</p>'+button("Registrar presença","registerPresence()","go")+button("Painel do professor","cloudLogin(false,\'admin\')");
   }else{
    const terminalAccess=destination==="terminal";
    html+='<small>'+(terminalAccess?'TERMINAL DE PRESENÇA':'ACESSO DO PROFESSOR')+'</small><h1>'+(terminalAccess?'Ativar terminal':'Entrar no painel')+'</h1>';
    if(terminalAccess)html+='<p>Professor: entre uma vez para liberar a câmera e o registro por CPF aos alunos.</p>';
    if(auth.setupRequired)html+='<p>O administrador ainda não foi cadastrado. Execute o assistente de instalação no computador autorizado.</p>';
    html+='<label>Usuário<input id="teacherUser" autocomplete="username"></label><label>Senha<input id="teacherPassword" type="password" autocomplete="current-password"></label>'+button(terminalAccess?"Ativar presença":"Entrar","teacherLogin(\'"+destination+"\')","go")+button("Voltar","cloudLogin()");
   }
   html+='</div></section>';
   view("login",html);return
  }
  if(!auth.vaultKey)throw Error("Conclua a configuração pelo computador autorizado.");
  cloudVaultKey=auth.vaultKey;
  cloudLoginState=await apiBase("GET");
  if(mode!=="login")return;
  if(!window.crypto||!crypto.subtle)throw Error("Este navegador não oferece a criptografia necessária.");
  let current=cloudLoginState;
  if(!current.envelope){
   const s=arr(rand(16)),k=await derive(cloudVaultKey,s),data={people:[],logs:[]};
   const envelope=await encryptSnapshot(data,k,s);
   try{const result=await apiBase("PUT",envelope,null);current={envelope,revision:result.revision}}
   catch(e){if(e.status!==409)throw e;current=await readCentral()}
  }
  let opened;
  try{opened=await openSnapshot(current.envelope,cloudVaultKey)}
  catch(e){
   view("login",'<section class="center"><h1>Atualizar proteção da base existente</h1><p>Informe a senha-mestra antiga uma única vez. Os registros serão preservados.</p><label>Senha antiga da base<input id="legacyVaultPW" type="password" autocomplete="off"></label>'+button("Atualizar base","upgradeLegacyVault()","go")+button("Sair","teacherLogout()")+'</section>');return;
  }
  salt=opened.salt;key=opened.key;adoptCloud(current.envelope,current.revision,opened.data);
  await initializeOfflineState();
  if(offlinePending.length)try{await flushOfflineQueue()}catch(e){}
  if(offlinePrepared)try{await cacheOfflineRoster(offlinePending.length?attachPending(db):db)}catch(e){}
  if(destination==="terminal"&&offlinePending.length)db=attachPending(db);
  openAuthorizedView(destination,restoreState);startSync();
 }catch(e){if(mode==="login"){if((destination==="terminal"||destination==="home")&&(e.network||e.status>=500)&&await reopenOfflineTerminal(restoreState))return;clearCloudSession(!restoreState);view("login",'<section class="center"><h1>Não foi possível acessar</h1><p>Verifique a conexão ou conclua a configuração inicial.</p>'+button("Tentar novamente",restoreState?"resumeNavigation()":"cloudLogin()","go")+((e.network||e.status>=500)?button("Registrar presença","registerPresence()"):"")+'</section>');msg(e.message)}}
}
function upgradeLegacyVault(){return run(async()=>{
 const password=$("legacyVaultPW").value;if(!password)return msg("Informe a senha antiga.");
 const current=await readCentral();let opened;
 try{opened=await openSnapshot(current.envelope,password)}catch{return msg("Senha antiga incorreta ou base inválida. Nenhum dado foi alterado.")}
 if(!confirm("Atualizar a proteção da base existente? Os registros serão preservados."))return;
 const s=arr(rand(16)),k=await derive(cloudVaultKey,s),envelope=await encryptSnapshot(opened.data,k,s),result=await apiBase("PUT",envelope,current.revision);
 salt=s;key=k;adoptCloud(envelope,result.revision,opened.data);openAuthorizedView(cloudDestination,cloudRestoreState);startSync();
})}
let logoutInFlight=false;
function terminalAccessUnavailable(){
 const notice=offlinePrepared||offlineOnly
  ?'Acesso do professor indisponível sem conexão. Continue registrando presenças no terminal.'
  :'Acesso do professor indisponível sem conexão. Conecte à internet para registrar novas presenças.';
 offlineMessage=notice;renderOfflineStatus();msg(notice);
}
async function teacherLogout(){
 if(logoutInFlight)return;
 const fromTerminal=mode==="pin";
 if(fromTerminal&&navigator.onLine===false){terminalAccessUnavailable();return}
 if(busy){msg("Aguarde a operação atual terminar.");return}
 logoutInFlight=true;busy=true;
 if(!fromTerminal){
  clearCloudSession();
  view("login",'<section class="center"><h1>Encerrando sessão…</h1></section>');
 }
 try{
  if(navigator.onLine===false)throw Error("Sem conexão com o serviço.");
  await authJSON("/api/auth/logout","POST",{});
  if(offlineFlushPromise)try{await offlineFlushPromise}catch(e){}
  clearCloudSession();
  busy=false;
  await cloudLogin();
 }catch(e){
  if(fromTerminal&&mode==="pin"){terminalAccessUnavailable();startSync();return}
  if(offlineFlushPromise)try{await offlineFlushPromise}catch(e){}
  clearCloudSession();
  view("login",'<section class="center"><h1>Sessão encerrada neste aparelho</h1><p>O encerramento no servidor ainda não foi confirmado. Reconecte à internet para concluir.</p>'+button("Voltar ao terminal offline","openOfflineFromError()","go")+button("Tentar novamente","teacherLogout()")+'</section>');
  msg(e.message);
 }finally{busy=false;logoutInFlight=false}
}
function exportBackupPage(){view("backup",button("Voltar aos dados","admin(\'data\')")+'<section><h1>Backup protegido</h1><p>Escolha uma senha exclusiva para o arquivo. Ela será necessária para restaurá-lo.</p><label>Senha do backup<input id="exportPW" type="password" autocomplete="new-password"></label><label>Confirme a senha<input id="exportAgain" type="password" autocomplete="new-password"></label>'+button("Baixar backup","exportProtectedBackup()","go")+'</section>');timer=setTimeout(terminal,180000)}
function exportProtectedBackup(){return run(async()=>{
 const p=$("exportPW").value;if(p.length<12||p!==$("exportAgain").value)return msg("Use pelo menos 12 caracteres e confirme a senha.");
 const s=arr(rand(16)),k=await derive(p,s),envelope=await encryptSnapshot(db,k,s);
 download(envelope,"tatame-"+date()+".json");admin();msg("Backup protegido baixado.");
})}
function mergePage(){view('merge',button('Voltar aos dados',"admin('data')")+'<section><h1>Importar dados antigos</h1><p>Adicione registros do backup protegido de outro aparelho. Dados que já existem serão preservados e diferenças serão apontadas para conferência.</p><label>Senha original do backup<input type="password" id="backupPW" autocomplete="off"></label><label>Backup protegido (.json)<input type="file" id="backupImport" accept=".json"></label>'+button('Importar backup','mergeOtherBackup(false)','go')+(protectedLocal()?button('Importar base local antiga','mergeOtherBackup(true)'):'')+'</section>');timer=setTimeout(terminal,180000)}
function mergeIncoming(current,incoming){
 const people=current.people.map(p=>Object.assign({},p)),map=new Map(),review=[],added=[];
 for(const old of incoming.people){
  const hits=people.filter(p=>p.id===old.id||(old.cpf&&p.cpf===old.cpf)||(old.sourceId&&p.sourceId===old.sourceId)||(old.registrationNo&&p.registrationNo===old.registrationNo)||normalized(p.name||'')===normalized(old.name||''));
  if(hits.length>1||hits.some(p=>p.cpf&&old.cpf&&p.cpf!==old.cpf)){review.push(old.name);continue}
  if(!hits.length){people.push(old);map.set(old.id,old.id);added.push(old);continue}
  const p=hits[0];map.set(old.id,p.id);
  let conflict=false;
  Object.keys(old).forEach(k=>{if(k==='id')return;if(!p[k]&&old[k])p[k]=old[k];else if(k!=='name'&&old[k]&&!equal(p[k],old[k]))conflict=true});
  if(conflict)review.push(old.name)
 }
 const marks=rawAttendance(current.logs),keys=new Set(marks.map(markKey));
 for(const l of rawAttendance(incoming.logs)){const id=map.get(l.id);if(!id)continue;const newLog=Object.assign({},l,{id}),k=markKey(newLog);if(!keys.has(k)){marks.push(newLog);keys.add(k)}}
 const logs=normalizeAttendance(marks);return {next:{people,logs},added:added.length,logsAdded:countNewSessions(current.logs,logs),review}
}
function mergeOtherBackup(local){return run(async()=>{
 const password=$('backupPW').value;if(!password)return msg('Informe a senha original do backup.');
 const file=$('backupImport').files[0];if(!local&&!file)return msg('Selecione o arquivo.');
 const envelope=local?protectedLocal():await readBackup(file);
 let old;try{old=(await openSnapshot(envelope,password)).data}catch(e){return msg('Senha incorreta ou backup inválido.')}
 const result=mergeIncoming(db,old),description=result.added+' alunos novos e '+result.logsAdded+' presenças novas.'+(result.review.length?' '+result.review.length+' cadastros com diferenças; dados existentes terão prioridade.':'');
 if(!confirm('Importar '+description))return;
 await saveCentral(result.next);admin();msg(description+(result.review.length?' Confira: '+result.review.join(', ').slice(0,350):''))
})}
async function refreshCentral(){return run(async()=>{
 const current=await readCentral(),data=await decryptSnapshot(current.envelope,key);adoptCloud(current.envelope,current.revision,data);admin();msg('Base sincronizada.')
})}
function githubLanding(){
 if(!/\.github\.io$/i.test(location.hostname))return false;
 const local=protectedLocal();
 if(!local){location.replace(siteURL);return true}
 view('legacy','<section class="center"><h1>O Tatame agora é compartilhado</h1><p>Encontramos dados antigos neste navegador. Exporte o backup protegido antes de abrir o sistema central e importe-o no painel do professor.</p>'+button('Exportar backup antigo','exportLegacy()','go')+'<a class="go" href="'+siteURL+'">Abrir Tatame central</a></section>');return true
}
function exportLegacy(){const local=protectedLocal();if(local)download(local,'tatame-base-antiga-'+date()+'.json')}

function prepareLegacyTerminal(){return run(async()=>{
 if(!cloudReady||!cloudVaultKey||!salt)throw Error("Atualize a base antes de ativar.");
 // Derive the existing key without changing or re-encrypting the snapshot.
 const material=await crypto.subtle.importKey("raw",bytes(cloudVaultKey),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new Uint8Array(salt),iterations:210000,hash:"SHA-256"},material,256);
 const encoded=packCipher(bits).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 const r=await timedFetch("/api/legacy/setup",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","X-Tatame-Legacy":"1"},body:JSON.stringify({key:encoded})});
 const result=await r.json();
 if(!r.ok)throw Error(result.error||"Não foi possível ativar o terminal antigo.");
 msg("Terminal antigo ativado. Defina uma senha exclusiva em Usuários administrativos e abra /legacy no iPad.");
})}
