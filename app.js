'use strict';
const $=id=>document.getElementById(id), slot='tatame.v1.'+location.pathname.replace(/index.html$/,''),enc=typeof TextEncoder==="undefined"?{encode:s=>Uint8Array.from(unescape(encodeURIComponent(s)),c=>c.charCodeAt(0))}:new TextEncoder(),bytes=s=>enc.encode(s),rand=n=>crypto.getRandomValues(new Uint8Array(n)),arr=x=>Array.from(new Uint8Array(x)),store=()=>localStorage.getItem(slot),button=(s,f,c='')=>'<button class="'+c+'" onclick="'+f+'">'+s+'</button>',esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),two=n=>('0'+n).slice(-2),date=()=>{let d=new Date();return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())};
let db,key,salt,raw,entry='',mode='',timer,stream,epoch=0,loading,month=date().slice(0,7),fails=0,until=0,busy=false,continuousCamera=false,holdUntil=0,lastCheckedId=null;
function msg(s){if(s)window.scrollTo(0,0);$('msg').textContent=s}
function view(m,h){if(m!=='studentForm'){photoDraft='';photoLoading=false;photoRevision++}pending=[];clearTimeout(timer);stopCam();mode=m;msg('');$('app').innerHTML=h;$('top').innerHTML=m==='pin'?button(demoMode?'Sair do teste':'Professor','login()'):m==='admin'?button('Abrir terminal','terminal()','lime'):'';$('day').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});window.scrollTo(0,0)}
function stopCam(){continuousCamera=false;holdUntil=0;lastCheckedId=null;$('status').className='';epoch++;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;releasePhotoCamera();$('v').srcObject=null;$('cam').hidden=true}
async function derive(p,s){let k=await crypto.subtle.importKey('raw',bytes(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(s),iterations:210000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function save(next){if(demoMode){db=next;return}
let iv=rand(12),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes(JSON.stringify(next))),str=JSON.stringify({salt,iv:arr(iv),data:packCipher(data)});
if(store()!==raw)throw Error('Outra janela alterou os dados. Reabra o terminal.');
try{localStorage.setItem(slot,str)}catch(e){throw Error('Armazenamento indisponível ou cheio. O cadastro anterior foi preservado. Faça um backup e confira o espaço.')}raw=str;db=next}
function packCipher(buf){const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s)}
function unpackCipher(data){return typeof data==='string'?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):new Uint8Array(data)}

async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){msg(e.message||'Falha ao salvar. Confira o espaço disponível.')}finally{busy=false}}
let demoMode=false;
function login(){entry='';
if(demoMode){demoMode=false;db=null;$('demoHint').textContent=''}
let fresh=!store();
view('login','<section id="welcome"><div class="scene"><small>JIU-JÍTSU</small><h1>Presença<br>no tatame</h1></div><div class="form"><small>ÁREA DO PROFESSOR</small><h1>'+(fresh?'Configure o terminal':'Acesse o painel')+'</h1><p>'+(fresh?'Crie uma senha para proteger os registros neste aparelho. Guarde-a para recuperar seus backups.':'Use sua senha para consultar presenças ou abrir o terminal.')+'</p><label>Senha do professor<input id="pw" autocomplete="off" type="password" placeholder="'+(fresh?'Mínimo de 10 caracteres':'Digite a senha')+'"></label>'+(fresh?'<label>Confirme a senha<input id="again" autocomplete="off" type="password" placeholder="Repita a senha"></label>':'')+button(fresh?'Criar terminal':'Entrar','unlock()','go')+(fresh?button('Testar sem cadastro','demo()'):'')+(db?button('Voltar','terminal()'):'<details><summary>Restaurar backup</summary><label>Digite a senha original acima e escolha o arquivo<input id="file" type="file" accept=".json"></label>'+button('Restaurar','unlock(true)')+'</details>')+'</div></section>');if(db)timer=setTimeout(terminal,30000)}
function demo(){demoMode=true;db={people:[{name:'Aluno de teste',cpf:'00000000000',id:'demo'}],logs:[]};$('demoHint').textContent='Demonstração · Use 11 zeros e toque em OK';terminal()}
function unlock(restore){run(async()=>{
if(!window.crypto||!crypto.subtle)return msg('Safari incompatível com a proteção dos registros. Use a demonstração.');let p=$('pw').value,r=store(),src=r;clearTimeout(timer);
if(restore){let f=$('file').files[0];if(!f||!p)return msg('Escolha o arquivo e digite a senha original.');if(r&&!confirm('Substituir todos os dados deste terminal pelo backup?'))return;src=await new Promise((ok,no)=>{let reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsText(f)})}
if(!src&&(p.length<10||p!==$('again').value))return msg('Use pelo menos 10 caracteres e repita a mesma senha.');
let obj=src?JSON.parse(src):{},s=obj.salt||arr(rand(16)),k=await derive(p,s),d={people:[],logs:[]};
if(src)try{d=JSON.parse(decodeBytes(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(obj.iv)},k,unpackCipher(obj.data))));if(!Array.isArray(d.people)||!Array.isArray(d.logs))throw Error();d.people.forEach(p=>{delete p.pin})}catch(e){return msg('Senha incorreta ou backup inválido.')}
if(restore){if(!src)throw Error('Backup vazio');localStorage.setItem(slot,src);}raw=src;salt=s;key=k;if(!src)await save(d);else db=d;admin()})}
function admin(){
let logs=db.logs.filter(l=>l.day.slice(0,7)===month),rows=db.people.map(p=>[p.name+(p.belt?' · '+p.belt:''),logs.filter(l=>l.id===p.id).length,p.face?'Sim':'—']);
view('admin','<h1>Painel do professor</h1>'+button('Novo aluno','studentForm(-1)','go')+button('Importar alunos do Excel','openImport()')+'<section><h2>Presenças por mês</h2><input id="month" type="month" value="'+month+'" onchange="changeMonth(this.value)"><p>'+logs.length+' presenças · '+db.people.length+' alunos</p><input type="search" placeholder="Buscar por nome ou ID" oninput="filterRoster(this.value)"><table><tr><th>Aluno</th><th>Dias</th><th>Facial</th><th>Perfil</th></tr>'+rows.map((r,i)=>'<tr id="row'+i+'">'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'<td>'+button('Ver perfil','profile('+i+')')+(db.people[i].cpf?'':'<div class="pending">CPF pendente</div>')+'</td></tr>').join('')+'</table>'+button('Exportar CSV','csv()','go')+'</section><section><h2>Dados deste iPad</h2><p>Salve uma cópia fora do navegador após cada treino. Para restaurar, bloqueie o painel.</p>'+button('Backup protegido','download(raw,\'tatame-\'+date()+\'.json\')','go')+button('Bloquear','location.reload()')+'</section>');timer=setTimeout(terminal,180000)}
function changeMonth(s){if(/^\d{4}-\d{2}$/.test(s)){month=s;admin()}}
function cpfField(){
 return '<label>CPF do aluno<input id="code" type="text" autocomplete="off" inputmode="numeric" maxlength="14" placeholder="000.000.000-00"></label>'
}
function readCPF(skip){
 const val=$('code').value.trim(),cpf=val.replace(/[.-]/g,'');
 if(!/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(val)||/^(\d)\1{10}$/.test(cpf))throw Error('Informe um CPF válido com 11 dígitos.');
 for(let n=9;n<=10;n++){
  let sum=0;
  for(let j=0;j<n;j++)sum+=Number(cpf[j])*(n+1-j);
  if((sum*10%11)%10!==Number(cpf[n]))throw Error('CPF inválido. Confira os números.');
 }
 if(db.people.some((p,i)=>i!==skip&&p.cpf===cpf))throw Error('Este CPF já pertence a outro cadastro.');
 return cpf
}
function add(){run(async()=>{
 const name=$('name').value.trim();
 if(!name)return msg('Informe o nome do aluno.');
 const cpf=readCPF();
 await save({people:db.people.concat({name,cpf,id:rand(16).join('-')}),logs:db.logs});
 profile(db.people.length-1);msg('Aluno cadastrado. O check-in por CPF já está disponível.')
})}
function profile(i){
 const p=db.people[i];
 if(!p)return admin();
 const history=db.logs.filter(l=>l.id===p.id&&l.day.slice(0,7)===month);
 view('profile',button('Voltar ao painel','admin()')+'<section>'+studentInfo(p,i)+'</section><section><h2>Reconhecimento facial</h2><p>'+(p.face?'Facial cadastrada.':'Facial ainda não cadastrada.')+'</p>'+button(p.face?'Atualizar facial':'Cadastrar facial','enroll('+i+')','go')+button('Testar câmera','camera(-1)')+(p.face?button('Remover facial','removeData('+i+',false)'):'')+'<p>Recurso experimental sem prova de vida. Cadastre apenas com autorização. O CPF funciona sem câmera.</p></section><section><h2>Presença manual</h2><p>'+(p.cpf?'CPF cadastrado · ***.***.***-'+esc(p.cpf.slice(-2)):'CPF pendente. Preencha para liberar a presença manual.')+'</p>'+cpfField()+button(p.cpf?'Atualizar CPF':'Salvar CPF','updateCPF('+i+')','go')+'</section><section><h2>Presenças em '+month.split('-').reverse().join('/')+'</h2>'+(history.length?'<table><tr><th>Dia</th><th>Hora</th><th>Método</th></tr>'+history.slice().reverse().map(l=>'<tr><td>'+esc(l.day.slice(-2))+'</td><td>'+esc(l.time)+'</td><td>'+esc(l.method)+'</td></tr>').join('')+'</table>':'<p>Nenhum registro neste mês.</p>')+'</section>'+button('Excluir aluno','removeData('+i+',true)','danger'));
 timer=setTimeout(terminal,180000)
}
function updateCPF(i){run(async()=>{
 const cpf=readCPF(i),updated=Object.assign({},db.people[i],{cpf});
 delete updated.pin;
 await save({people:db.people.map((p,j)=>j===i?updated:p),logs:db.logs});
 profile(i);msg('CPF salvo.')
})}
function removeData(i,all){
 const p=db.people[i];
 if(confirm(all?'Excluir '+p.name+' e todo o histórico?':'Excluir a facial de '+p.name+'?'))run(async()=>{
  await save({people:all?db.people.filter(x=>x!==p):db.people.map(x=>x===p?Object.assign({},x,{face:null}):x),logs:all?db.logs.filter(x=>x.id!==p.id):db.logs});
  if(all)admin();else profile(i)
 })
}
function download(data,name){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('csv')?'text/csv;charset=utf-8':'application/json'}));a.download=name;a.target='_blank';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function csv(){let rows=[['Aluno','Dias no mês','Data','Hora','Método']];db.people.forEach(p=>{let ls=db.logs.filter(l=>l.id===p.id&&l.day.slice(0,7)===month);if(!ls.length)rows.push([p.name,0,'','','']);ls.forEach(l=>rows.push([p.name,ls.length,l.day,l.time,l.method]))});download('\uFEFF'+rows.map(r=>r.map(s=>'"'+String(s).replace(/^([\s]*[=+@-])/,"'$1").replace(/"/g,'""')+'"').join(';')).join('\r\n'),'presenca-'+month+'.csv')}
function terminal(){if(busy){timer=setTimeout(terminal,400);return}entry='';view('pin','<section class="center"><small>CHECK-IN • JIU-JÍTSU</small><h1>Marque sua presença</h1>'+(db.people.some(p=>p.face)?button('Abrir reconhecimento facial','camera(-2)','go')+'<p>ou digite seu CPF</p>':'<p>Digite os 11 números do seu CPF</p>')+'<div class="dots" id="dots"></div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'⌫',0,'OK'].map((x,i)=>button(x,'tap('+i+')',i===11?'lime':'')).join('')+'</div></section>');dots()}
function dots(){$('dots').textContent='●'.repeat(entry.length)+'○'.repeat(11-entry.length)}
function tap(i){
 if(busy)return;
 if(!continuousCamera)stopCam();
 msg('');clearTimeout(timer);
 timer=setTimeout(()=>{if(continuousCamera&&mode==='pin'){entry='';dots();msg('')}else terminal()},20000);
 if(i===9)entry=entry.slice(0,-1);
 else if(i===11){
  if(Date.now()<until)return msg('Aguarde 30 segundos.');
  if(entry.length!==11)return msg('Digite os 11 números do CPF.');
  const p=db.people.find(p=>p.cpf===entry);entry='';dots();
  if(p)return check(p,'CPF');
  if(++fails>=5){until=Date.now()+30000;fails=0}
  return msg('CPF não reconhecido. Procure o professor.')
 }else if(entry.length<11)entry+=i===10?0:i+1;
 dots()
}
function check(p,method){return run(async()=>{
 const keepCamera=continuousCamera&&mode==='pin',token=epoch;
 if(!keepCamera)stopCam();
 fails=0;
 const day=date(),dup=db.logs.some(l=>l.id===p.id&&l.day===day);
 if(!dup)await save({people:db.people,logs:db.logs.concat({id:p.id,day,time:new Date().toTimeString().slice(0,5),method})});
 if(mode!=='pin'||(keepCamera&&token!==epoch))return;
 if(keepCamera){
  clearTimeout(timer);lastCheckedId=p.id;holdUntil=Date.now()+3000;entry='';dots();
  $('status').className='confirmed';
  $('status').textContent=(dup?'Presença já registrada':'Presença confirmada!')+' · '+p.name.split(' ')[0];
  msg('');return
 }
 view('ok','<section class="center"><h1>'+(dup?'Presença já registrada':'Presença confirmada!')+'</h1><p>'+esc(p.name.split(' ')[0])+' · '+day.split('-').reverse().join('/')+'</p></section>');timer=setTimeout(terminal,3000)
})}
function enroll(i){if(confirm('Cadastrar a facial de '+db.people[i].name+'? Confirme a autorização e enquadre somente este aluno.'))camera(i)}
function models(){if(!loading)loading=new Promise((ok,no)=>{let s=document.createElement('script');s.onload=ok;s.onerror=no;s.src='model/face-api.min.js';document.head.appendChild(s)}).then(()=>Promise.all([faceapi.nets.tinyFaceDetector,faceapi.nets.faceLandmark68TinyNet,faceapi.nets.faceRecognitionNet].map(n=>n.loadFromUri('./model'))));return loading}
function match(vec,skip){let list=db.people.filter(p=>p.face&&p!==skip).map(p=>({p,d:Math.sqrt(p.face.reduce((v,x,i)=>v+(x-vec[i])**2,0))})).sort((a,b)=>a.d-b.d);return list.length&&list[0].d<0.45&&(!list[1]||list[1].d-list[0].d>0.08)?list[0].p:null}
const waitFrame=ms=>new Promise(ok=>setTimeout(ok,ms));
async function continuousScan(token,v,status){
 let emptyFrames=0;
 while(epoch===token&&continuousCamera&&mode==='pin'){
  if(stream&&stream.getTracks().every(t=>t.readyState==='ended'))throw Error('Câmera desconectada.');
  if(Date.now()<holdUntil||busy||document.hidden){await waitFrame(260);continue}
  status.className='';
  if(entry){status.textContent='Registro por CPF em andamento. A câmera continua ligada.';await waitFrame(260);continue}
  if(v.readyState<2){status.textContent='Aguardando imagem da câmera…';await waitFrame(400);continue}
  status.textContent='Aproxime-se e olhe para a câmera';
  const faces=await faceapi.detectAllFaces(v,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.55})).withFaceLandmarks(true).withFaceDescriptors();
  if(epoch!==token||!continuousCamera||mode!=='pin')return;
  if(entry||busy||Date.now()<holdUntil||document.hidden){await waitFrame(300);continue}
  if(!faces.length){if(++emptyFrames>=2)lastCheckedId=null}
  else {
   emptyFrames=0;
   if(faces.length!==1)status.textContent='Aproxime-se uma pessoa por vez.';
   else {
    const found=match(Array.from(faces[0].descriptor));
    if(!found)status.textContent='Rosto não reconhecido. Tente novamente ou use o CPF.';
    else if(found.id!==lastCheckedId)await check(found,'Facial');
    else status.textContent='Presença já conferida. Próximo aluno, por favor.'
   }
  }
  await waitFrame(400)
 }
}
async function camera(i){
 if(i===-2&&continuousCamera)return;
 stopCam();let token=epoch,person=db.people[i],v=$('v'),status=$('status');
 if(i===-2){entry='';dots();clearTimeout(timer);continuousCamera=true}
 msg('');$('cam').hidden=false;window.scrollTo(0,0);status.textContent='Permita o acesso à câmera frontal.';
 try{
  let st=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640}}});
  if(epoch!==token){st.getTracks().forEach(t=>t.stop());return}
  stream=st;v.srcObject=st;await v.play();if(epoch!==token)return;
  if(i===-1){status.textContent='Câmera disponível. Nenhuma imagem foi salva.';return}
  status.textContent='Carregando reconhecimento…';await models();if(epoch!==token)return;
  if(i===-2){await continuousScan(token,v,status);return}
  for(let j=0;j<9&&epoch===token;j++){
   status.textContent='Olhe para a câmera • '+person.name;
   let faces=await faceapi.detectAllFaces(v,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.55})).withFaceLandmarks(true).withFaceDescriptors();
   if(epoch!==token)return;
   if(faces.length===1){
    let vec=Array.from(faces[0].descriptor),found=match(vec,person);
    stopCam();if(found)return msg('Rosto semelhante a outro cadastro. Verifique.');
    if(confirm('Salvar o modelo facial de '+person.name+'?'))run(async()=>{
     await save({people:db.people.map(p=>p===person?Object.assign({},p,{face:vec}):p),logs:db.logs});profile(i);msg('Facial cadastrada.')
    });return
   }
   await waitFrame(300)
  }
  if(epoch===token){stopCam();msg('Não foi possível identificar um único rosto. Tente novamente ou use o CPF.')}
 }catch(e){if(epoch===token){stopCam();loading=null;msg('Câmera ou reconhecimento indisponível. Verifique o Safari, a permissão e a conexão. Use o CPF.')}}
}
try{login()}catch(e){msg('Abra pelo HTTPS em um Safari com armazenamento e criptografia disponíveis.')}

function decodeBytes(b){return typeof TextDecoder==='undefined'?decodeURIComponent(escape(arr(b).map(x=>String.fromCharCode(x)).join(''))):new TextDecoder().decode(b)}