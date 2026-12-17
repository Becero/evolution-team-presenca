(function(){
 'use strict';
 const el=id=>document.getElementById(id),labels={login_professor:'Login do professor',terminal_moderno_ativado:'Terminal moderno ativado',terminal_antigo_configurado:'Terminal antigo configurado',terminal_antigo_ativado:'Terminal antigo ativado',offline_ativado:'Modo offline ativado',offline_desativado:'Modo offline desativado',cadastro_criado:'Cadastro criado',cadastro_editado:'Cadastro editado',cadastro_excluido:'Cadastro excluído',cadastros_atualizados:'Cadastros atualizados',cadastros_unificados:'Cadastros unificados',presencas_atualizadas:'Presenças atualizadas',base_atualizada:'Base atualizada',base_inicializada:'Base inicializada',convite_criado:'Convite criado',convite_cancelado:'Convite cancelado',cadastro_por_convite:'Cadastro atualizado por convite',usuario_criado:'Usuário criado',relatorio_consultado:'Relatório consultado',relatorio_exportado:'Relatório exportado',backup_exportado:'Backup exportado',senha_terminal_configurada:'Senha do terminal configurada',senha_terminal_revogada:'Senha do terminal revogada',link_grupo_criado:'Link do grupo criado',link_grupo_cancelado:'Link do grupo cancelado',cadastro_pendente:'Cadastro enviado para aprovação',cadastro_aprovado:'Cadastro aprovado',cadastro_rejeitado:'Cadastro rejeitado'};
 const status=(text,good=false)=>{const n=el('status');n.textContent=text||'';n.hidden=!text;n.className='status'+(good?' good':'');};
 async function api(path,method='POST',payload={}){
  const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Tatame-Audit':'1'},...(method==='POST'?{body:JSON.stringify(payload)}:{})});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Falha ao consultar dados.');return data;
 }
 let entries=[],next=null,busy=false,loadingAudit=false,activeFilters={},namesAvailable=true;
 const dateFormat=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 function render(){
  const tbody=el('entries');tbody.textContent='';
  for(const item of entries){
   const row=document.createElement('tr');
   const details=[item.target,item.detail].filter(Boolean).join(' · ');
   const values=[item.actor,labels[item.action]||item.action,item.studentName||'—',details||'—',dateFormat.format(new Date(item.occurred_at*1000))];
   for(const [i,label] of ['Usuário','Ação','Aluno','Detalhes','Data e hora'].entries()){
    const td=document.createElement('td');td.dataset.label=label;td.textContent=values[i]||'—';row.append(td);
   }
   tbody.append(row);
  }
  if(!entries.length){const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=5;cell.className='audit-empty';cell.textContent='Nenhum registro encontrado.';row.append(cell);tbody.append(row);}
  const n=entries.length;el('auditNotice').textContent=(n?n+' registro'+(n===1?'':'s')+' exibido'+(n===1?'':'s')+(next?' · há registros anteriores':''):'')+(!namesAvailable?' · Os nomes dos alunos não estão disponíveis no momento.':'');
  el('more').hidden=!next;
 }
 function collectFilters(){return {actor:el('filterActor').value,student:el('filterStudent').value,action:el('filterAction').value,from:el('filterFrom').value,to:el('filterTo').value};}
 function filterOptions(id,options,all){
  const select=el(id),selected=select.value;select.textContent='';
  const first=document.createElement('option');first.value='';first.textContent=all;select.append(first);
  for(const [value,label] of options){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
  if(selected&&options.some(([value])=>value===selected))select.value=selected;
 }
 async function load(reset=true){
  if(loadingAudit)return;
  const filters=reset?collectFilters():activeFilters;
  if(filters.from&&filters.to&&filters.from>filters.to)throw Error('A data inicial deve ser anterior ou igual à data final.');
  loadingAudit=true;for(const id of ['applyFilter','clearFilter','refresh','more'])el(id).disabled=true;
  el('auditNotice').textContent='Consultando histórico…';
  try{
   const r=await api('/api/audit/list','POST',{...filters,before:reset?0:next});
   if(reset)activeFilters=filters;
   entries=reset?r.rows:entries.concat(r.rows);next=r.next;namesAvailable=r.namesAvailable;
   filterOptions('filterActor',r.filters.actors.map(a=>[a,a]),'Todos');
   filterOptions('filterStudent',r.filters.students.map(p=>[p.id,p.name]),'Todos');
   filterOptions('filterAction',r.filters.actions.map(a=>[a,labels[a]||a]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')),'Todas');
   render();
  }finally{loadingAudit=false;for(const id of ['applyFilter','clearFilter','refresh','more'])el(id).disabled=false;}
 }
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
 const failed=e=>{el('auditNotice').textContent=e.message;};
 el('auditFilters').onsubmit=e=>{e.preventDefault();load().catch(failed);};
 el('clearFilter').onclick=()=>{el('auditFilters').reset();load().catch(failed);};
 el('refresh').onclick=()=>load().catch(failed);el('more').onclick=()=>load(false).catch(failed);
 (async()=>{try{await users();await load();el('newUser').hidden=false;el('auditPanel').hidden=false;}catch(e){status(e.message+' Entre no painel com uma conta de administrador.');}})();
}());
