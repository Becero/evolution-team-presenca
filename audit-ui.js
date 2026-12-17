(function(){
 'use strict';
 const el=id=>document.getElementById(id),labels={login_professor:'Login do professor',terminal_moderno_ativado:'Terminal moderno ativado',terminal_antigo_configurado:'Terminal antigo configurado',terminal_antigo_ativado:'Terminal antigo ativado',offline_ativado:'Modo offline ativado',offline_desativado:'Modo offline desativado',cadastro_criado:'Cadastro criado',cadastro_editado:'Cadastro editado',cadastro_excluido:'Cadastro excluído',cadastros_atualizados:'Cadastros atualizados',cadastros_unificados:'Cadastros unificados',presencas_atualizadas:'Presenças atualizadas',base_atualizada:'Base atualizada',base_inicializada:'Base inicializada',convite_criado:'Convite criado',convite_cancelado:'Convite cancelado',cadastro_por_convite:'Cadastro atualizado por convite',usuario_criado:'Usuário criado',relatorio_consultado:'Relatório consultado',relatorio_exportado:'Relatório exportado',backup_exportado:'Backup exportado',senha_terminal_configurada:'Senha do terminal configurada',senha_terminal_revogada:'Senha do terminal revogada',link_grupo_criado:'Link do grupo criado',link_grupo_cancelado:'Link do grupo cancelado',cadastro_pendente:'Cadastro enviado para aprovação',cadastro_aprovado:'Cadastro aprovado',cadastro_rejeitado:'Cadastro rejeitado'};
 const status=(text,good=false)=>{const n=el('status');n.textContent=text||'';n.hidden=!text;n.className='status'+(good?' good':'');};
 async function api(path,method='POST',payload={}){
  const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Tatame-Audit':'1'},...(method==='POST'?{body:JSON.stringify(payload)}:{})});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Falha ao consultar dados.');return data;
 }
 let entries=[],next=null,busy=false;
 function render(){
  el('entries').textContent='';const query=el('filter').value.trim().toLowerCase();
  for(const item of entries.filter(r=>[r.actor,labels[r.action]||r.action,r.detail,r.subject].join(' ').toLowerCase().includes(query))){
   const row=document.createElement('div');row.className='row';const content=document.createElement('div'),who=document.createElement('strong'),text=document.createElement('span'),date=document.createElement('small');
   who.textContent=item.actor; text.textContent=(labels[item.action]||item.action)+(item.detail?' · '+item.detail:'')+(item.subject?' · '+item.subject:'');
   date.textContent=new Date(item.occurred_at*1000).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});content.append(who,text);row.append(content,date);el('entries').append(row);
  }
  if(!el('entries').children.length){const p=document.createElement('p');p.textContent='Nenhum registro encontrado.';el('entries').append(p);}
  el('more').hidden=!next;
 }
 async function load(reset=true){const r=await api('/api/audit/list','POST',{before:reset?0:next});entries=reset?r.rows:entries.concat(r.rows);next=r.next;render();}
 async function users(){const r=await api('/api/auth/teachers','GET'),codes=await api('/api/terminal/admin/list');el('users').textContent='';
  for(const u of r.teachers){
   const row=document.createElement('div');row.className='row';const info=document.createElement('div'),name=document.createElement('strong'),tag=document.createElement('span'),actions=document.createElement('div');actions.className='actions';
   name.textContent=u.display_name+' ('+u.username+')';tag.className='tag';tag.textContent=u.role==='admin'?'Administrador':'Professor';info.append(name,tag);
   const configured=codes.configured.includes(u.id),state=document.createElement('span');state.className='tag'+(configured?'':' warn');state.textContent=configured?'Senha do terminal ativa':'Senha do terminal pendente';info.append(state);
   const configure=document.createElement('button');configure.textContent=configured?'Alterar senha do terminal':'Definir senha do terminal';configure.onclick=()=>{el('terminalOwner').textContent=u.display_name+' ('+u.username+')';el('terminalTeacherId').value=u.id;el('terminalPassword').value='';el('terminalForm').hidden=false;el('terminalPassword').focus();};
   actions.append(configure);
   if(configured){const revoke=document.createElement('button');revoke.textContent='Revogar senha';revoke.onclick=async()=>{if(!confirm('Revogar a senha e encerrar os terminais que a utilizaram?'))return;try{await api('/api/terminal/admin/revoke','POST',{teacherId:u.id});await users();await load();status('Senha revogada.',true);}catch(e){status(e.message);}};actions.append(revoke);}
   row.append(info,actions);el('users').append(row);
  }
 }
 el('terminalForm').onsubmit=async event=>{event.preventDefault();if(busy)return;busy=true;const btn=el('terminalForm').querySelector('button[type=submit]');btn.disabled=true;try{
  await api('/api/terminal/admin/configure','POST',{teacherId:el('terminalTeacherId').value,password:el('terminalPassword').value});
  el('terminalPassword').value='';el('terminalForm').hidden=true;await users();await load();status('Senha exclusiva do terminal configurada. Use-a no terminal de presença.',true);
 }catch(e){status(e.message);}finally{busy=false;btn.disabled=false;}};
 el('cancelTerminalPassword').onclick=()=>{el('terminalPassword').value='';el('terminalForm').hidden=true;};
 el('newUser').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  if(!confirm('Criar uma nova conta com permissões de administrador?'))return;
  busy=true;const button=el('newUser').querySelector('button');button.disabled=true;try{
   await api('/api/auth/teachers','POST',{username:el('username').value,displayName:el('displayName').value,password:el('password').value,role:'admin'});
   el('password').value='';await users();await load();status('Administrador criado. Entre com o novo usuário e a senha escolhida.',true);
  }catch(e){status(e.message);}finally{busy=false;button.disabled=false;}
 };
 el('filter').oninput=render;el('refresh').onclick=()=>load().catch(e=>status(e.message));el('more').onclick=()=>load(false).catch(e=>status(e.message));
 (async()=>{try{await users();await load();el('newUser').hidden=false;el('auditPanel').hidden=false;}catch(e){status(e.message+' Entre no painel com uma conta de administrador.');}})();
}());
