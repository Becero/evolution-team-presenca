'use strict';
// Shared encrypted snapshot; only the signed-in site owner can read or write it.
let cloudRevision=null,cloudReady=false,syncTimer=null,syncing=false;
const siteURL='https://tatame-presenca-gf82.animatedridge32.chatgpt.site/';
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
async function teacherLogin(){
 return run(async()=>{
  const username=$("teacherUser").value.trim(),password=$("teacherPassword").value;
  if(!username||!password)return msg("Informe usuário e senha.");
  await authJSON("/api/auth/login","POST",{username,password});
  cloudLogin()
 })
}
async function firstAdmin(){
 return run(async()=>{
  const bootstrapToken=$("bootstrapToken").value,username=$("bootstrapUser").value.trim(),displayName=$("bootstrapName").value.trim(),password=$("bootstrapPassword").value;
  if(!bootstrapToken||!username||!password)return msg("Preencha token, usuário e senha.");
  await authJSON("/api/auth/bootstrap","POST",{bootstrapToken,username,displayName,password});
  cloudLogin()
 })
}
async function cloudLogin(){
 clearSyncTimer();
 if(demoMode){demoMode=false;db=null;$("demoHint").textContent=""}
 entry="";view("login",'<section class="center"><h1>Verificando acesso…</h1><p>Conectando ao sistema Evolution Team.</p></section>');
 try{
  const auth=await authJSON("/api/auth/me");
  if(mode!=="login")return;
  if(!auth.authenticated){
   let html='<section id="welcome"><div class="scene"><small>EVOLUTION TEAM</small><h1>Presença<br>no tatame</h1></div><div class="form"><small>ACESSO SEGURO</small>';
   if(auth.setupRequired){
    html+='<h1>Configuração inicial</h1><p>Crie a conta de administrador. O token inicial deve ser configurado como secret BOOTSTRAP_TOKEN no Cloudflare.</p><label>Token de instalação<input id="bootstrapToken" type="password" autocomplete="off"></label><label>Nome do administrador<input id="bootstrapName" autocomplete="name"></label><label>Usuário<input id="bootstrapUser" autocomplete="username"></label><label>Senha (mínimo 12 caracteres)<input id="bootstrapPassword" type="password" autocomplete="new-password"></label>'+button("Criar administrador","firstAdmin()","go");
   }else{
    html+='<h1>Entrar no sistema</h1><p>Use sua conta individual de professor.</p><label>Usuário<input id="teacherUser" autocomplete="username"></label><label>Senha<input id="teacherPassword" type="password" autocomplete="current-password"></label>'+button("Entrar","teacherLogin()","go");
   }
   html+=button("Testar sem cadastro","demo()")+'</div></section>';
   view("login",html);return
  }
  cloudLoginState=await apiBase("GET");
  if(mode!=="login")return;
  const existing=!!cloudLoginState.envelope,local=!!protectedLocal();
  let html='<section id="welcome"><div class="scene"><small>EVOLUTION TEAM</small><h1>Presença<br>no tatame</h1></div><div class="form"><small>PROFESSOR · '+esc(auth.user.displayName||auth.user.username)+'</small><h1>'+(existing?'Desbloquear base da academia':'Configurar base da academia')+'</h1>';
  html+='<p>Autenticação individual confirmada. A base de dados permanece protegida por criptografia e usa uma senha-mestra separada das contas dos professores.</p>';
  html+='<label>Senha-mestra da base<input id="pw" type="password" autocomplete="off" placeholder="Senha da base"></label>';
  if(existing){html+=button("Abrir painel","cloudUnlock('existing')","go")}
  else{
   if(local)html+=button("Usar dados deste aparelho","cloudUnlock('local')","go")+'<p class="mini">Use a senha original desta base local.</p>';
   html+='<details '+(!local?'open':'')+'><summary>Importar backup protegido</summary><label>Arquivo de backup<input id="file" type="file" accept=".json"></label>'+button("Importar backup","cloudUnlock('restore')","go")+'</details>';
   html+='<details><summary>Criar base vazia</summary><label>Confirme a senha-mestra (mínimo 12 caracteres)<input id="again" type="password" autocomplete="new-password"></label>'+button("Criar base vazia","cloudUnlock('new')")+'</details>';
  }
  html+=button("Sair da conta","teacherLogout()")+'</div></section>';
  view("login",html);cloudStatus(existing?"Base central disponível":"Aguardando configuração inicial");
 }catch(e){if(mode==="login"){view("login",'<section class="center"><h1>Não foi possível acessar</h1><p>Verifique a configuração do Cloudflare e tente novamente.</p>'+button("Tentar novamente","cloudLogin()","go")+button("Testar sem cadastro","demo()")+'</section>');msg(e.message)}}
}
async function teacherLogout(){
 try{await authJSON("/api/auth/logout","POST",{});}catch(e){}
 clearSyncTimer();cloudReady=false;db=null;key=null;salt=null;raw=null;cloudLogin()
}
function cloudUnlock(action){return run(async()=>{
 const p=$('pw').value;
 if(!p)return msg('Informe a senha da academia.');
 if(!window.crypto||!crypto.subtle)return msg('Este Safari não oferece criptografia necessária. Atualize o navegador ou use outro aparelho.');
 let current=await apiBase('GET');
 if(current.envelope){
  if(action!=='existing')return msg('A base central já foi configurada em outro dispositivo. Reabra a tela e use a senha da academia.');
  let opened;try{opened=await openSnapshot(current.envelope,p)}catch(e){return msg('Senha incorreta. Utilize a mesma senha usada ao configurar a academia.')}
  salt=opened.salt;key=opened.key;adoptCloud(current.envelope,current.revision,opened.data);admin();startSync();return
 }
 if(action==='existing')return msg('A base não foi encontrada. Reabra a tela para configurar.');
 let data={people:[],logs:[]},k,s;
 if(action==='new'){
  if(p.length<10||p!==$('again').value)return msg('Use ao menos 10 caracteres e confirme a senha.');
  if(!confirm('Criar uma base central vazia? Se já possui alunos em outro aparelho, escolha a importação.'))return;
  s=arr(rand(16));k=await derive(p,s)
 }else{
  let envelope;
  if(action==='local')envelope=protectedLocal();
  else {const f=$('file').files[0];if(!f)return msg('Selecione um backup protegido.');envelope=await readBackup(f)}
  if(!envelope)return msg('Nenhum cadastro local encontrado.');
  let opened;try{opened=await openSnapshot(envelope,p)}catch(e){return msg('Senha original incorreta ou backup inválido.')}
  data=opened.data;s=opened.salt;k=opened.key;
  if(!confirm('Migrar '+data.people.length+' alunos e '+data.logs.length+' presenças para a base central? Os dados locais continuarão preservados.'))return
 }
 const envelope=await encryptSnapshot(data,k,s),result=await apiBase('PUT',envelope,null);
 salt=s;key=k;adoptCloud(envelope,result.revision,data);admin();startSync();msg('Base central configurada. Use esta senha nos demais aparelhos.')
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
