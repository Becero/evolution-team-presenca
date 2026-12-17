(function(){
 'use strict';
 const el=id=>document.getElementById(id);
 let busy=false,terminalTrigger=null;
 const status=(text,good=false)=>{const n=el('status');n.textContent=text||'';n.hidden=!text;n.className='status'+(good?' good':'');};
 async function api(path,method='POST',payload={}){
  const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Tatame-Audit':'1'},...(method==='POST'?{body:JSON.stringify(payload)}:{})});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Falha ao consultar dados.');return data;
 }
 function closeUser(focus=false){
  el('newUser').reset();el('newUser').hidden=true;el('addUser').setAttribute('aria-expanded','false');
  if(focus)el('addUser').focus();
 }
 function closeTerminal(focus=false){
  el('terminalForm').reset();el('terminalOwner').textContent='';el('terminalForm').hidden=true;
  if(terminalTrigger){terminalTrigger.setAttribute('aria-expanded','false');if(focus)terminalTrigger.focus();terminalTrigger=null;}
 }
 function openTerminal(u,trigger){
  if(busy)return;
  closeUser();closeTerminal();status('');
  terminalTrigger=trigger;trigger.setAttribute('aria-expanded','true');
  el('terminalOwner').textContent=u.display_name+' ('+u.username+')';
  el('terminalTeacherId').value=u.id;el('terminalForm').hidden=false;el('terminalPassword').focus();
 }
 async function users(){
  const [r,codes]=await Promise.all([api('/api/auth/teachers','GET'),api('/api/terminal/admin/list')]);
  el('users').textContent='';
  for(const u of r.teachers){
   const row=document.createElement('div');row.className='row';
   const info=document.createElement('div'),name=document.createElement('strong'),tag=document.createElement('span'),actions=document.createElement('div');
   info.className='management-user-info';actions.className='actions';
   name.textContent=u.display_name+' ('+u.username+')';tag.className='tag';tag.textContent=u.role==='admin'?'Administrador':'Professor';info.append(name,tag);
   const configured=codes.configured.includes(u.id),state=document.createElement('span');state.className='tag'+(configured?'':' warn');state.textContent=configured?'Senha do terminal ativa':'Senha do terminal pendente';info.append(state);
   const configure=document.createElement('button');configure.textContent=configured?'Alterar senha do terminal':'Definir senha do terminal';
   configure.setAttribute('aria-expanded','false');configure.setAttribute('aria-controls','terminalForm');configure.onclick=()=>openTerminal(u,configure);
   actions.append(configure);
   if(configured){const revoke=document.createElement('button');revoke.textContent='Revogar senha';revoke.onclick=()=>run(async()=>{
    if(!confirm('Revogar a senha e encerrar os terminais que a utilizaram?'))return;
    await api('/api/terminal/admin/revoke','POST',{teacherId:u.id});closeTerminal();await users();status('Senha revogada.',true);
   },revoke);actions.append(revoke);}
   row.append(info,actions);el('users').append(row);
  }
 }
 async function run(fn,button){
  if(busy)return;busy=true;button.disabled=true;
  try{await fn();}catch(e){status(e.message);}finally{busy=false;button.disabled=false;}
 }
 el('tatameLogo').onclick=()=>{if(!busy&&!el('tatameLogo').disabled)location.href='/?view=overview';};
 el('addUser').onclick=()=>{
  if(busy)return;
  if(!el('newUser').hidden){closeUser(true);return;}
  closeTerminal();closeUser();status('');el('newUser').hidden=false;el('addUser').setAttribute('aria-expanded','true');el('username').focus();
 };
 el('cancelUser').onclick=()=>{if(!busy)closeUser(true);};
 el('cancelTerminalPassword').onclick=()=>{if(!busy)closeTerminal(true);};
 el('terminalForm').onsubmit=event=>{
  event.preventDefault();return run(async()=>{
   await api('/api/terminal/admin/configure','POST',{teacherId:el('terminalTeacherId').value,password:el('terminalPassword').value});
   closeTerminal();await users();status('Senha exclusiva do terminal configurada.',true);
  },el('terminalForm').querySelector('button[type=submit]'));
 };
 el('newUser').onsubmit=event=>{
  event.preventDefault();
  if(busy||!confirm('Criar uma nova conta com permissões de administrador?'))return;
  return run(async()=>{
   await api('/api/auth/teachers','POST',{username:el('username').value,displayName:el('displayName').value,password:el('password').value,role:'admin'});
   closeUser();await users();status('Administrador criado. Entre com o novo usuário e a senha escolhida.',true);
  },el('newUser').querySelector('button[type=submit]'));
 };
 (async()=>{try{await users();el('usersPanel').hidden=false;el('tatameLogo').disabled=false;}catch(e){status(e.message+' Entre no painel com uma conta de administrador.');}})();
}());
