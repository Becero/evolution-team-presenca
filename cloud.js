'use strict';
// Shared encrypted snapshot; only the signed-in site owner can read or write it.
let cloudRevision=null,cloudReady=false,syncTimer=null,syncing=false;
const siteURL='https://evolution-team-presenca-free.guilherme-becel.workers.dev/';
async function apiBase(method,envelope,revision){
 const options={method,credentials:'same-origin',cache:'no-store',headers:{'X-Tatame-Request':'central-v1'}};
 if(method==='PUT'){options.headers['Content-Type']='application/json';options.headers['X-Tatame-Revision']=revision||'new';options.body=envelope}
 let r;
 try{r=await fetch('/api/base',options)}catch(e){throw Error('Sem conexão com o banco central. Verifique a internet.')}
 let result;try{result=await r.json()}catch(e){throw Error('Não foi possível acessar a base central. Entre no site com sua conta.')}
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
 d.people.forEach(p=>{delete p.pin});return d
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
function startSync(){clearSyncTimer();if(!cloudReady||demoMode)return;syncTimer=setTimeout(syncLoop,12000)}
async function syncLoop(){
 if(!cloudReady||demoMode)return;
 if(!busy&&!syncing&&['pin','admin'].includes(mode)&&!entry&&!document.hidden){
  syncing=true;
  try{
   const current=await readCentral();
   if(current.revision!==cloudRevision&&!busy&&['pin','admin'].includes(mode)&&!entry){
    const data=await decryptSnapshot(current.envelope,key);
    if(!busy&&['pin','admin'].includes(mode)&&!entry){adoptCloud(current.envelope,current.revision,data);if(mode==='admin'){const s=$('rosterSearch');const q=s?s.value:'';admin();if($('rosterSearch')){$('rosterSearch').value=q;filterRoster(q)}}}
   }
  }catch(e){cloudStatus('Conexão instável · novas presenças exigem internet')}
  finally{syncing=false}
 }
 startSync()
}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function logKey(l){return l.id+'|'+l.day}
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
 const oldLogs=new Set(base.logs.map(logKey)),logSet=new Set(remote.logs.map(logKey));let logs=remote.logs.slice();
 if(removed.size){if(remote.logs.some(l=>removed.has(l.id)&&!oldLogs.has(logKey(l))))throw Error('O aluno recebeu uma presença em outro aparelho. Atualize o painel antes de excluir.');logs=logs.filter(l=>!removed.has(l.id))}
 for(const l of next.logs)if(!oldLogs.has(logKey(l))&&!logSet.has(logKey(l))){if(!people.some(p=>p.id===l.id))throw Error('Aluno removido em outro aparelho. Atualize o painel.');logSet.add(logKey(l));logs.push(l)}
 return {people,logs}
}
async function saveCentral(next){
 if(!cloudReady)throw Error('Abra a base central antes de salvar.');
 const base=db,originalRevision=cloudRevision;
 let target=next,revision=originalRevision;
 for(let attempt=0;attempt<4;attempt++){
  const envelope=await encryptSnapshot(target,key,salt);
  try{
   const result=await apiBase('PUT',envelope,revision);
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
 let r;try{r=await fetch(path,options)}catch(e){throw Error("Sem conexão com o serviço de autenticação.")}
 let data;try{data=await r.json()}catch(e){throw Error("Resposta inválida do serviço de autenticação.")}
 if(!r.ok)throw Error(data.error||"Falha na autenticação.");
 return data
}
async function teacherLogin(destination="admin"){
 return run(async()=>{
  const username=$("teacherUser").value.trim(),password=$("teacherPassword").value;
  if(!username||!password)return msg("Informe usuário e senha.");
  await authJSON("/api/auth/login","POST",{username,password});
  await cloudLogin(true,destination);
 })
}
let cloudVaultKey=null;
function clearCloudSession(){
 clearSyncTimer();cloudReady=false;db=null;key=null;salt=null;raw=null;cloudVaultKey=null;cloudLoginState=null;
}
let cloudDestination="home";
async function cloudLogin(open=false,destination="home"){
 cloudDestination=destination;
 clearSyncTimer();
 if(demoMode){demoMode=false;db=null;$("demoHint").textContent=""}
 entry="";view("login",'<section class="center"><h1>Verificando acesso…</h1><p>Conectando ao sistema Evolution Team.</p></section>');
 try{
  const auth=await authJSON("/api/auth/me");
  if(mode!=="login")return;
  if(!auth.authenticated||!open){
   clearCloudSession();
   let html='<section id="welcome"><div class="scene"><small>EVOLUTION TEAM</small><h1>Presença<br>no tatame</h1></div><div class="form">';
   if(destination==="home"){
    html+='<small>CONTROLE DE PRESENÇA</small><h1>Registre sua presença</h1><p>Reconhecimento facial ou CPF.</p>'+button("Abrir reconhecimento facial / CPF","cloudLogin(true,\'terminal\')","go")+button("Painel do professor","cloudLogin(false,\'admin\')")+ '<p class="mini">Na primeira utilização, o professor autoriza o terminal com seu usuário e senha.</p>'+button("Testar sem cadastro","demo()");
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
  salt=opened.salt;key=opened.key;adoptCloud(current.envelope,current.revision,opened.data);if(destination==="terminal")terminal();else admin();startSync();
 }catch(e){if(mode==="login"){clearCloudSession();view("login",'<section class="center"><h1>Não foi possível acessar</h1><p>Verifique a conexão ou conclua a configuração inicial.</p>'+button("Tentar novamente","cloudLogin()","go")+button("Testar sem cadastro","demo()")+'</section>');msg(e.message)}}
}
function upgradeLegacyVault(){return run(async()=>{
 const password=$("legacyVaultPW").value;if(!password)return msg("Informe a senha antiga.");
 const current=await readCentral();let opened;
 try{opened=await openSnapshot(current.envelope,password)}catch{return msg("Senha antiga incorreta ou base inválida. Nenhum dado foi alterado.")}
 if(!confirm("Atualizar a proteção da base existente? Os registros serão preservados."))return;
 const s=arr(rand(16)),k=await derive(cloudVaultKey,s),envelope=await encryptSnapshot(opened.data,k,s),result=await apiBase("PUT",envelope,current.revision);
 salt=s;key=k;adoptCloud(envelope,result.revision,opened.data);if(cloudDestination==="terminal")terminal();else admin();startSync();
})}
async function teacherLogout(){
 clearCloudSession();
 try{await authJSON("/api/auth/logout","POST",{});await cloudLogin()}
 catch(e){view("login",'<section class="center"><h1>Não foi possível encerrar a sessão</h1>'+button("Tentar novamente","teacherLogout()","go")+'</section>');msg(e.message)}
}
function exportBackupPage(){view("backup",button("Voltar ao painel","admin()")+'<section><h1>Backup protegido</h1><p>Escolha uma senha exclusiva para o arquivo. Ela será necessária para restaurá-lo.</p><label>Senha do backup<input id="exportPW" type="password" autocomplete="new-password"></label><label>Confirme a senha<input id="exportAgain" type="password" autocomplete="new-password"></label>'+button("Baixar backup","exportProtectedBackup()","go")+'</section>')}
function exportProtectedBackup(){return run(async()=>{
 const p=$("exportPW").value;if(p.length<12||p!==$("exportAgain").value)return msg("Use pelo menos 12 caracteres e confirme a senha.");
 const s=arr(rand(16)),k=await derive(p,s),envelope=await encryptSnapshot(db,k,s);
 download(envelope,"tatame-"+date()+".json");admin();msg("Backup protegido baixado.");
})}
function mergePage(){view('merge',button('Voltar ao painel','admin()')+'<section><h1>Importar dados antigos</h1><p>Adicione registros do backup protegido de outro aparelho. Dados que já existem serão preservados e diferenças serão apontadas para conferência.</p><label>Senha original do backup<input type="password" id="backupPW" autocomplete="off"></label><label>Backup protegido (.json)<input type="file" id="backupImport" accept=".json"></label>'+button('Importar backup','mergeOtherBackup(false)','go')+(protectedLocal()?button('Importar base local antiga','mergeOtherBackup(true)'):'')+'</section>');timer=setTimeout(terminal,180000)}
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
 const logs=current.logs.slice(),keys=new Set(logs.map(logKey));
 for(const l of incoming.logs){const id=map.get(l.id);if(!id)continue;const newLog=Object.assign({},l,{id}),k=logKey(newLog);if(!keys.has(k)){logs.push(newLog);keys.add(k)}}
 return {next:{people,logs},added:added.length,logsAdded:logs.length-current.logs.length,review}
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
