(function(){
 'use strict';
 const el=id=>document.getElementById(id);
 const status=(message,good=false)=>{const box=el('status');box.textContent=message||'';box.className='status'+(good?' good':'');box.hidden=!message;};
 async function api(path,payload={}){
  const r=await fetch('/api/enrollment/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Tatame-Enrollment':'1'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(payload)});
  const result=await r.json();if(!r.ok)throw new Error(result.error||'Serviço indisponível. Tente novamente.');return result;
 }
 if(el('adminPage')){
  let students=[],busy=false;
  el('tatameLogo').onclick=()=>{if(!busy&&!el('tatameLogo').disabled)location.href='/?view=overview';};
  const labels={none:'Sem convite',active:'Convite ativo',used:'Enviado',expired:'Vencido ou cancelado'};
  function render(){
   const list=el('students');list.textContent='';
   const query=el('search').value.trim().toLowerCase();
   for(const p of students.filter(p=>String(p.name).toLowerCase().includes(query))){
    const row=document.createElement('div');row.className='row';
    const info=document.createElement('div'),name=document.createElement('strong');name.textContent=p.name;info.append(name);
    for(const [text,warn] of [[labels[p.status]||'Sem convite',p.status!=='used'],[p.hasCPF?'CPF cadastrado':'CPF pendente',!p.hasCPF],[p.hasFace?'Facial cadastrada':'Facial pendente',!p.hasFace]]){
     const tag=document.createElement('span');tag.className='tag'+(warn?' warn':'');tag.textContent=text;info.append(tag);
    }
    const actions=document.createElement('div');actions.className='actions';
    const create=document.createElement('button');create.className='primary';create.textContent=p.status==='active'?'Gerar novo link':'Gerar link';create.disabled=busy;
    create.onclick=async()=>{if(busy)return;if(p.status==='active'&&!confirm('Cancelar o link anterior e gerar outro?'))return;busy=true;render();status('Gerando convite...');try{
      const r=await api('admin/create',{id:p.id});el('linkName').textContent='Convite de '+p.name;el('inviteLink').value=location.origin+'/cadastro#'+r.token;el('linkbox').hidden=false;status('Link gerado. Envie em particular.',true);await refresh(false);el('linkbox').scrollIntoView({behavior:'smooth'});
     }catch(e){status(e.message);}finally{busy=false;render();}};
    actions.append(create);
    if(p.status==='active'){const revoke=document.createElement('button');revoke.textContent='Cancelar link';revoke.disabled=busy;revoke.onclick=async()=>{if(busy||!confirm('Cancelar o convite deste aluno?'))return;busy=true;render();try{await api('admin/revoke',{id:p.id});el('linkbox').hidden=true;el('inviteLink').value='';await refresh(false);status('Convite cancelado.',true);}catch(e){status(e.message);}finally{busy=false;render();}};actions.append(revoke);}
    row.append(info,actions);list.append(row);
   }
   if(!list.children.length){const p=document.createElement('p');p.textContent='Nenhum aluno encontrado.';list.append(p);}
  }
  async function refresh(show=true){if(show)status('Carregando alunos...');try{const r=await api('admin/list');el('tatameLogo').disabled=false;students=r.students.sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));render();if(show)status('');}catch(e){status(e.message);}}
  let groupActive=false;
  async function refreshGroup(){
   const r=await api('group/admin/list');groupActive=r.active;el('groupStatus').textContent=r.active?'Link ativo · vence '+new Date(r.expiresAt*1000).toLocaleDateString('pt-BR'):'Nenhum link ativo';el('createGroup').textContent=r.active?'Gerar novo link':'Gerar link do grupo';el('revokeGroup').hidden=!r.active;
   const list=el('pendingRows');list.textContent='';
   if(!r.pending.length){const p=document.createElement('p');p.textContent='Nenhum envio aguardando aprovação.';list.append(p);}
   for(const item of r.pending){
    const row=document.createElement('div');row.className='row';const info=document.createElement('div'),name=document.createElement('strong'),photo=document.createElement('img'),text=document.createElement('p'),actions=document.createElement('div');actions.className='actions';
    name.textContent=item.name;photo.src=item.photo;photo.alt='Foto enviada pelo aluno';photo.style.cssText='width:90px;height:90px;object-fit:cover;border-radius:8px;display:block;margin:8px 0';
    const cpf=item.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4');text.textContent='CPF: '+cpf+' · '+(item.hasFace?'Com facial':'Somente foto')+' · '+new Date(item.receivedAt*1000).toLocaleString('pt-BR');
    info.append(name,photo,text);
    if(item.cpfChanged||item.profileChanged){const warning=document.createElement('p');warning.className='status';warning.textContent=item.profileChanged?'Cadastro alterado depois do envio: rejeite e peça nova atualização.':'CPF diferente do cadastro atual. Confira a identidade antes de aprovar.';info.append(warning);}
    for(const [action,label] of [['approve','Aprovar'],['reject','Rejeitar']]){
     const b=document.createElement('button');b.textContent=label;if(action==='approve'){b.className='primary';b.disabled=item.profileChanged;}
     b.onclick=async()=>{if(!confirm(action==='approve'?'Confirma a identidade deste aluno e a atualização dos dados?':'Rejeitar este envio? O aluno poderá enviar novamente.'))return;b.disabled=true;try{await api('group/admin/review',{id:item.id,action});status(action==='approve'?'Cadastro atualizado.':'Envio rejeitado.',true);await refreshGroup();await refresh(false);}catch(e){status(e.message);b.disabled=false;}};
     actions.append(b);
    }
    row.append(info,actions);list.append(row);
   }
  }
  el('createGroup').onclick=async()=>{if(groupActive&&!confirm('Cancelar o link anterior e gerar um novo para o grupo?'))return;const b=el('createGroup');b.disabled=true;try{const r=await api('group/admin/create');el('groupLink').value=location.origin+'/cadastro#'+r.token;el('groupLinkbox').hidden=false;status('Link do grupo criado.',true);await refreshGroup();}catch(e){status(e.message);}finally{b.disabled=false;}};
  el('revokeGroup').onclick=async()=>{if(!confirm('Cancelar o link do grupo? Envios pendentes serão preservados.'))return;try{await api('group/admin/revoke');el('groupLink').value='';el('groupLinkbox').hidden=true;await refreshGroup();status('Link cancelado.',true);}catch(e){status(e.message);}};
  el('copyGroup').onclick=async()=>{const n=el('groupLink');try{await navigator.clipboard.writeText(n.value);status('Link do grupo copiado.',true);}catch{n.focus();n.select();try{if(!document.execCommand('copy'))throw Error();status('Link do grupo copiado.',true);}catch{status('Selecione e copie o link manualmente.');}}};
  el('refreshPending').onclick=()=>refreshGroup().catch(e=>status(e.message));
  refreshGroup().catch(e=>status(e.message));
  el('search').oninput=render;
  el('closeLink').onclick=()=>{el('linkbox').hidden=true;el('inviteLink').value='';};
  el('copy').onclick=async()=>{const input=el('inviteLink');try{await navigator.clipboard.writeText(input.value);status('Link copiado.',true);}catch(e){input.focus();input.select();try{if(!document.execCommand('copy'))throw new Error();status('Link copiado.',true);}catch{status('Selecione e copie o link manualmente.');}}};
  refresh();return;
 }
 let token=location.hash.slice(1),group=token.startsWith('g_'),photo=null,canvas=null,modelPromise=null,busy=false,photoTicket=0;
 if(location.hash)history.replaceState(null,'',location.pathname+location.search);
 const form=el('studentForm');
 async function start(){
  if(!/^(?:g_)?[A-Za-z0-9_-]{43}$/.test(token)){status('Abra o link de cadastro enviado pelo professor.');el('intro').hidden=true;return;}
  try{const r=await api(group?'group/open':'open',{token});if(group){el('studentName').hidden=true;const select=el('studentSelect');select.hidden=false;select.required=true;const first=document.createElement('option');first.value='';first.textContent='Selecione seu nome';select.append(first);for(const p of r.students){const o=document.createElement('option');o.value=p.selection;o.textContent=p.name;select.append(o);}el('intro').textContent='Selecione seu nome, informe o CPF e envie sua foto ao professor.';}else{el('studentName').value=r.name;el('intro').textContent='Confira seu nome, informe o CPF e envie sua foto.';}form.hidden=false;}catch(e){el('intro').hidden=true;status(e.message);}
 }
 function models(){
  if(!modelPromise)modelPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/model/face-api.min.js';script.onload=resolve;script.onerror=()=>reject(new Error('Não foi possível carregar a facial.'));document.head.append(script);}).then(()=>Promise.all([faceapi.nets.tinyFaceDetector,faceapi.nets.faceLandmark68TinyNet,faceapi.nets.faceRecognitionNet].map(n=>n.loadFromUri('/model')))).catch(e=>{modelPromise=null;throw e;});
  return modelPromise;
 }
 function decode(file){
  return new Promise((resolve,reject)=>{
   if(!file||file.size>20*1024*1024){reject(new Error('Selecione uma foto de até 20 MB.'));return;}
   const image=new Image(),url=URL.createObjectURL(file);
   image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Formato de imagem indisponível. Tire outra foto.'));};
   image.onload=()=>{try{const w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(1,640/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));c.getContext('2d').drawImage(image,0,0,c.width,c.height);resolve(c);}catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};
   image.src=url;
  });
 }
 function thumbnail(c){
  const t=document.createElement('canvas'),scale=Math.min(1,240/Math.max(c.width,c.height));t.width=Math.max(1,Math.round(c.width*scale));t.height=Math.max(1,Math.round(c.height*scale));t.getContext('2d').drawImage(c,0,0,t.width,t.height);
  for(let q=.85;q>=.2;q-=.1){const value=t.toDataURL('image/jpeg',q);if(value.length<=34000)return value;}throw new Error('Não foi possível reduzir a foto.');
 }
 el('cpf').oninput=function(){const n=this.value.replace(/\D/g,'').slice(0,11);this.value=n.replace(/^(\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3}\.\d{3})(?=\d)/,'$1-');};
 el('photo').onchange=async function(){
  const ticket=++photoTicket;photo=null;canvas=null;el('preview').hidden=true;el('send').disabled=true;status('Preparando foto...');
  try{const c=await decode(this.files[0]);if(ticket!==photoTicket)return;canvas=c;photo=thumbnail(c);el('preview').src=photo;el('preview').hidden=false;status('');}
  catch(e){if(ticket===photoTicket)status(e.message||'Não foi possível abrir a foto.');}
  finally{if(ticket===photoTicket)el('send').disabled=false;}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(busy||!photo||!canvas||!el('privacy').checked)return status('Confira o CPF, a foto e a autorização.');
  busy=true;const controls=Array.from(form.querySelectorAll('input,select,button'));controls.forEach(x=>x.disabled=true);
  try{
   const payload={token,cpf:el('cpf').value,photo,privacy:true,...(group?{selection:el('studentSelect').value}:{})};
   if(el('consent').checked){
    status('Preparando reconhecimento facial...');
    await models();status('Analisando sua foto...');
    const faces=await faceapi.detectAllFaces(canvas,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:.55})).withFaceLandmarks(true).withFaceDescriptors();
    if(faces.length!==1)throw new Error('Não encontramos exatamente um rosto. Tire outra foto ou desmarque a opção facial para enviar apenas a foto.');
    const vec=Array.from(faces[0].descriptor);
    if(vec.length!==128||!vec.every(v=>Number.isFinite(v)&&Math.abs(v)<=2))throw new Error('Facial inválida. Tire outra foto ou envie somente a foto.');
    payload.face=vec;payload.consent=true;
   }
   status('Salvando cadastro...');await api(group?'group/submit':'submit',payload);if(group){el('finishedTitle').textContent='Cadastro enviado!';el('finishedText').textContent='O professor vai conferir seus dados antes de atualizar o cadastro.';}
   token='';canvas=null;photo=null;form.reset();el('studentName').value='';el('preview').removeAttribute('src');form.hidden=true;el('intro').hidden=true;status('');el('finished').hidden=false;
  }catch(e){status(e.message||'Não foi possível concluir. Tente novamente.');}finally{busy=false;controls.forEach(x=>x.disabled=false);}
 };
 start();
}());
