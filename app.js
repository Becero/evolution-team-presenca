'use strict';
const $=id=>document.getElementById(id), slot='tatame.v1.'+location.pathname.replace(/index.html$/,''),enc=typeof TextEncoder==="undefined"?{encode:s=>Uint8Array.from(unescape(encodeURIComponent(s)),c=>c.charCodeAt(0))}:new TextEncoder(),bytes=s=>enc.encode(s),rand=n=>crypto.getRandomValues(new Uint8Array(n)),arr=x=>Array.from(new Uint8Array(x)),store=()=>localStorage.getItem(slot),button=(s,f,c='')=>'<button class="'+c+'" onclick="'+f+'">'+s+'</button>',esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),two=n=>('0'+n).slice(-2),date=()=>academyClock().day;
function academyClock(){const d=new Date();try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d),m={};p.forEach(x=>m[x.type]=x.value);if(m.year&&m.month&&m.day&&m.hour&&m.minute)return {day:m.year+'-'+m.month+'-'+m.day,time:(m.hour==='24'?'00':m.hour)+':'+m.minute}}catch(e){}return {day:d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate()),time:two(d.getHours())+':'+two(d.getMinutes())}}
let db,key,salt,raw,entry='',mode='',timer,stream,epoch=0,loading,month=date().slice(0,7),fails=0,until=0,busy=false,continuousCamera=false,holdUntil=0,lastCheckedId=null;
function msg(s){if(s)window.scrollTo(0,0);$('msg').textContent=s}
function view(m,h){if(m!=='attendanceImport')attendanceImportRows=[];if(m!=='studentForm'){photoDraft='';photoLoading=false;photoRevision++}pending=[];clearTimeout(timer);stopCam();mode=m;msg('');const panel=panelModes.includes(m);$('tatameLogo').disabled=!panel||!cloudReady;if(!panel)mobileMenuOpen=false;document.body.classList.toggle('admin-ui',panel);$('app').innerHTML=panel?adminShell(m,h):h;$('top').innerHTML=m==='pin'?button('Professor','login()'):panel?'Painel do professor':'';$('day').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});window.scrollTo(0,0);rememberNavigation()}
function stopCam(){continuousCamera=false;holdUntil=0;lastCheckedId=null;$('status').className='';$('status').textContent='';epoch++;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;releasePhotoCamera();$('v').srcObject=null;$('cam').hidden=true;if(mode==='pin')rememberNavigation()}
async function derive(p,s){let k=await crypto.subtle.importKey('raw',bytes(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(s),iterations:210000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function save(next){await saveCentral(next)}
function packCipher(buf){const a=new Uint8Array(buf);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s)}
function unpackCipher(data){return typeof data==='string'?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):new Uint8Array(data)}

async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){msg(e.message||'Falha ao salvar. Confira o espaço disponível.')}finally{busy=false}}
function login(){if(mode==="pin")return teacherLogout();return cloudLogin()}
const adminPages={overview:'Visão geral',students:'Alunos',attendance:'Presenças e relatórios',reports:'Presenças e relatórios',data:'Importação e exportação',settings:'Configurações'};
let mobileMenuOpen=false,adminPage='overview',attendanceMonth='',attendanceStart='',attendanceEnd='',attendanceMethod='',attendanceSlot='',attendanceQuery='',attendancePage=1,attendancePageSize='15',rosterQuery='',rosterPage=1;
const panelModes=['admin','profile','studentForm','import','attendanceImport','backup','merge'];
function adminShell(m,content){
 const active=m==='profile'||m==='studentForm'?'students':m==='import'||m==='attendanceImport'||m==='backup'||m==='merge'?'data':adminPage;
 const selected=active==='reports'?'attendance':active;
 const navButton=k=>'<button class="nav-link'+(selected===k?' active':'')+'" '+(selected===k?'aria-current="page" ':'')+'onclick="navigateAdmin(\''+k+'\')">'+adminPages[k]+'</button>';
 const nav=['overview','students','attendance'].map(navButton).join('')+'<span class="nav-group-label">Administração</span>'+['data','settings'].map(navButton).join('')+button('Usuários administrativos',"openManagement('usuarios')",'nav-link')+button('Auditoria',"openManagement('auditoria')",'nav-link');
 return '<div class="panel-layout"><aside id="panelSidebar" class="panel-sidebar'+(mobileMenuOpen?' mobile-open':'')+'"><div class="panel-brand"><small>EVOLUTION TEAM</small><strong>Área do professor</strong></div><button type="button" id="mobileMenuToggle" class="mobile-menu-toggle" aria-expanded="'+String(mobileMenuOpen)+'" aria-controls="panelMobileNav panelMobileActions" onclick="toggleMobileMenu()"><span>Menu</span><strong>'+esc(adminPages[active])+'</strong><span class="mobile-menu-arrow" aria-hidden="true">▾</span></button><nav id="panelMobileNav" aria-label="Menu do professor">'+nav+'</nav><div id="panelMobileActions" class="panel-side-footer">'+button('Abrir terminal facial / CPF','terminal()','go')+button('Atualizar base','refreshCentral()')+button('Sair','teacherLogout()','nav-logout')+'</div></aside><div class="panel-content">'+content+'</div></div>'
}
// Only per-tab navigation metadata is retained; authentication remains server-side.
const navigationSlot=slot+'.navigation';
let activeStudentId=null;
function forgetNavigation(){try{sessionStorage.removeItem(navigationSlot)}catch(e){}}
function rememberNavigation(){
 if((!cloudReady&&!offlineOnly)||!db)return;
 let state;
 if(mode==='pin'||mode==='ok')state={destination:'terminal',camera:mode==='pin'&&continuousCamera};
 else if(cloudReady&&panelModes.includes(mode))state={destination:'admin',screen:mode,page:adminPage,studentId:activeStudentId,month,attendanceMonth,attendanceStart,attendanceEnd,attendanceMethod,attendanceSlot,attendancePage:attendanceQuery?1:attendancePage,attendancePageSize,rosterPage:rosterQuery?1:rosterPage};
 else return;
 try{sessionStorage.setItem(navigationSlot,JSON.stringify(state))}catch(e){}
}
function readNavigation(){
 try{const v=JSON.parse(sessionStorage.getItem(navigationSlot)||'null');return v&&['admin','terminal'].includes(v.destination)?v:null}catch(e){return null}
}
function resumeNavigation(){
 if(location.search==='?view=overview'){
  const state={destination:'admin',screen:'admin',page:'overview'};
  try{sessionStorage.setItem(navigationSlot,JSON.stringify(state));history.replaceState(null,'',location.pathname)}catch(e){}
  return cloudLogin(true,'admin',state);
 }
 const state=readNavigation();return state?cloudLogin(true,state.destination,state):login()
}
function restoreAdminFilters(state){
 if(!state)return;
 const validMonth=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
 if(validMonth(state.month))month=state.month;
 attendanceMonth=validMonth(state.attendanceMonth)?state.attendanceMonth:'';
 attendanceStart=typeof state.attendanceStart==='string'&&validAttendanceDate(state.attendanceStart)?state.attendanceStart:'';
 attendanceEnd=typeof state.attendanceEnd==='string'&&validAttendanceDate(state.attendanceEnd)?state.attendanceEnd:'';
 if(['','Facial','CPF','Importado'].includes(state.attendanceMethod))attendanceMethod=state.attendanceMethod;
 if(['','manha','noite','extra'].includes(state.attendanceSlot))attendanceSlot=state.attendanceSlot;
 if(['15','30','50','100','all'].includes(state.attendancePageSize))attendancePageSize=state.attendancePageSize;
 const page=n=>Number.isSafeInteger(n)&&n>0&&n<100000?n:1;
 attendancePage=page(state.attendancePage);rosterPage=page(state.rosterPage)
}
function openAuthorizedView(destination,state){
 if(destination==='terminal'){
  terminal();
  if(state&&state.camera===true&&mode==='pin')camera(-2);
  return
 }
 if(!state||state.destination!=='admin'){admin('overview');return}
 restoreAdminFilters(state);
 const page=Object.prototype.hasOwnProperty.call(adminPages,state.page)?state.page:'overview';adminPage=page;
 const studentIndex=typeof state.studentId==='string'?db.people.findIndex(p=>p.id===state.studentId):-1;
 if(state.screen==='profile'&&studentIndex>=0){profile(studentIndex);return}
 if(state.screen==='studentForm'){if(studentIndex>=0||state.studentId===null)studentForm(studentIndex);else admin('students');return}
 if(state.screen==='import'){openImport();return}
 if(state.screen==='attendanceImport'){openAttendanceImport();return}
 if(state.screen==='backup'){exportBackupPage();return}
 if(state.screen==='merge'){mergePage();return}
 admin(page)
}
function toggleMobileMenu(){mobileMenuOpen=!mobileMenuOpen;const sidebar=$('panelSidebar'),toggle=$('mobileMenuToggle');if(sidebar)sidebar.classList.toggle('mobile-open',mobileMenuOpen);if(toggle)toggle.setAttribute('aria-expanded',String(mobileMenuOpen))}
function goLogoHome(){if(!cloudReady||!db||!panelModes.includes(mode)||busy)return;if(adminPage==="overview"&&mode==="admin")return; navigateAdmin("overview")}
function navigateAdmin(page){if(busy)return;if(mode==='studentForm'&&!confirm('Sair da ficha sem salvar as alterações?'))return;if(adminPages[page]){mobileMenuOpen=false;admin(page);if(page==='reports')auditClient('relatorio_consultado',month).catch(e=>msg(e.message));}}
function openManagement(page){if(busy||!['usuarios','auditoria'].includes(page))return;if(mode==='studentForm'&&!confirm('Sair da ficha sem salvar as alterações?'))return;location.href='/'+page}
function panelHeading(title,subtitle,actions=''){return '<div class="panel-heading"><div><h1>'+title+'</h1>'+(subtitle?'<p>'+subtitle+'</p>':'')+'</div><div class="panel-actions">'+actions+'</div></div>'}
function stat(label,value,detail=''){return '<div class="panel-stat"><span>'+label+'</span><strong>'+value+'</strong>'+(detail?'<small>'+detail+'</small>':'')+'</div>'}
function mobileRows(headers,rows){return rows.replace(/<tr>([\s\S]*?)<\/tr>/g,(row,cells)=>{let i=0;return '<tr>'+cells.replace(/<td(?=[\s>])([^>]*)>/g,(tag,attrs)=>{const label=headers[i++]||'';return /\bcolspan=/.test(attrs)?tag:'<td'+attrs+' data-label="'+esc(label).replace(/"/g,'&quot;')+'">'})+'</tr>'})}
function tableWrap(headers,rows,empty='Nenhum registro encontrado.'){return '<div class="panel-table-wrap"><table class="panel-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+ (mobileRows(headers,rows)||'<tr><td colspan="'+headers.length+'" class="panel-empty">'+empty+'</td></tr>')+'</tbody></table></div>'}
function studentName(id){const p=db.people.find(x=>x.id===id);return p?p.name:'Aluno não localizado'}
function presenceRows(logs){return logs.map(l=>'<tr><td>'+esc(studentName(l.id))+'</td><td>'+esc(l.day.split('-').reverse().join('/'))+'</td><td>'+esc(l.time||'—')+'</td><td>'+esc(attendanceLabel(l))+'</td><td><span class="panel-tag">'+esc(l.method||'—')+'</span></td></tr>').join('')}
function overviewContent(){
 const today=db.logs.filter(l=>l.day===date()),monthLogs=db.logs.filter(l=>l.day.slice(0,7)===date().slice(0,7)),facials=db.people.filter(p=>p.face).length;
 const recent=db.logs.slice().sort((a,b)=>(b.day+' '+b.time).localeCompare(a.day+' '+a.time)).slice(0,5);
 return panelHeading('Visão geral','Acompanhe a frequência e os alunos da academia.',button('Abrir terminal','terminal()','go'))+
 '<div class="panel-stats">'+stat('Alunos cadastrados',db.people.length)+stat('Presentes hoje',new Set(today.map(l=>l.id)).size,today.length+' presenças em treinos')+stat('Presenças neste mês',monthLogs.length)+stat('Faciais cadastradas',facials,db.people.length-facials+' pendentes')+'</div>'+
 '<div class="panel-overview-grid"><section><div class="panel-section-header"><h2>Últimas presenças</h2>'+button('Ver todas','navigateAdmin(\'attendance\')')+'</div>'+tableWrap(['Aluno','Data','Hora','Treino','Método'],presenceRows(recent),'Nenhuma presença registrada ainda.')+'</section><section class="panel-quick"><h2>Ações rápidas</h2>'+button('Cadastrar aluno','studentForm(-1)','go')+button('Consultar alunos','navigateAdmin(\'students\')')+button('Relatório mensal','navigateAdmin(\'reports\')')+button('Importar dados','navigateAdmin(\'data\')')+'</section></div>'
}
const rosterPerPage=12;
function rosterContent(){
 return panelHeading('Alunos','Gerencie cadastros, faixas e reconhecimento facial.',button('+ Novo aluno','studentForm(-1)','go')+'<a href="/convites">Convites de cadastro</a>'+(jabbarPair()?button('Unificar Jabbar / Prof Jabbar','mergeJabbar()'):'') )+
 '<section><div class="panel-toolbar"><label class="panel-search">Buscar aluno<input type="search" id="rosterSearch" placeholder="Nome, CPF ou número de cadastro" oninput="searchStudents(this.value)"></label><span id="rosterCount" class="panel-count" aria-live="polite"></span></div><div class="panel-table-wrap"><table class="panel-table"><thead><tr><th>Aluno</th><th>Faixa</th><th>CPF</th><th>Facial</th><th></th></tr></thead><tbody id="rosterRows"></tbody></table></div><div class="panel-pagination" id="rosterPagination"></div></section>'
}
function searchStudents(value){rosterQuery=value;rosterPage=1;renderRoster()}
function moveRosterPage(n){rosterPage+=n;renderRoster()}
function renderRoster(){
 const target=$('rosterRows');if(!target)return;
 const q=normalized(rosterQuery||''),hits=db.people.map((p,i)=>({p,i})).filter(({p})=>normalized([p.name,p.cpf,p.sourceId,p.registrationNo].filter(Boolean).join(' ')).includes(q)).sort((a,b)=>String(a.p.name).localeCompare(String(b.p.name),'pt-BR'));
 const pages=Math.max(1,Math.ceil(hits.length/rosterPerPage));rosterPage=Math.max(1,Math.min(rosterPage,pages));
 const slice=hits.slice((rosterPage-1)*rosterPerPage,rosterPage*rosterPerPage);
 target.innerHTML=mobileRows(['Aluno','Faixa','CPF','Facial',''],slice.map(({p,i})=>'<tr><td><strong>'+esc(p.name)+'</strong>'+(p.registrationNo||p.sourceId?'<small class="panel-sub">'+esc(p.registrationNo||p.sourceId)+'</small>':'')+'</td><td>'+esc(p.belt||'Não informada')+'</td><td><span class="panel-tag '+(p.cpf?'good':'warn')+'">'+(p.cpf?'Cadastrado':'Pendente')+'</span></td><td><span class="panel-tag '+(p.face?'good':'warn')+'">'+(p.face?'Cadastrada':'Pendente')+'</span></td><td>'+button('Ver perfil','profile('+i+')')+'</td></tr>').join(''))||'<tr><td colspan="5" class="panel-empty">Nenhum aluno encontrado.</td></tr>';
 $('rosterCount').textContent=hits.length+' aluno(s)';
 $('rosterPagination').innerHTML='<button '+(rosterPage===1?'disabled ':'')+'onclick="moveRosterPage(-1)">Anterior</button><span>Página '+rosterPage+' de '+pages+'</span><button '+(rosterPage===pages?'disabled ':'')+'onclick="moveRosterPage(1)">Próxima</button>';
 rememberNavigation();
}
function refreshAttendance(reset=true){if(reset)attendancePage=1;renderAttendance();clearTimeout(timer);timer=setTimeout(terminal,180000)}
function validAttendanceDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return !isNaN(d.getTime())&&d.toISOString().slice(0,10)===v}
function changeAttendancePeriod(field,v){
 if(field==='month'&&(v===''||/^\d{4}-(0[1-9]|1[0-2])$/.test(v)))attendanceMonth=v;
 else if(field==='start'&&(v===''||validAttendanceDate(v)))attendanceStart=v;
 else if(field==='end'&&(v===''||validAttendanceDate(v)))attendanceEnd=v;
 else return;
 refreshAttendance()
}
function setAttendancePeriod(preset){
 attendanceMonth='';attendanceStart='';attendanceEnd='';
 if(preset==='today')attendanceStart=attendanceEnd=date();
 if(preset==='month')attendanceMonth=date().slice(0,7);
 if($('attendanceMonth'))$('attendanceMonth').value=attendanceMonth;
 if($('attendanceStart'))$('attendanceStart').value=attendanceStart;
 if($('attendanceEnd'))$('attendanceEnd').value=attendanceEnd;
 refreshAttendance()
}
function attendancePeriodError(){
 if(attendanceStart&&attendanceEnd&&attendanceStart>attendanceEnd)return 'A data inicial não pode ser posterior à data final.';
 if(attendanceMonth&&((attendanceStart&&attendanceStart.slice(0,7)>attendanceMonth)||(attendanceEnd&&attendanceEnd.slice(0,7)<attendanceMonth)))return 'O intervalo não coincide com o mês selecionado. Ajuste as datas ou limpe o mês.';
 return ''
}
function changeAttendanceMethod(value){if(['','CPF','Facial','Importado'].includes(value)){attendanceMethod=value;refreshAttendance()}}
function changeAttendanceSlot(v){if(['','manha','noite','extra'].includes(v)){attendanceSlot=v;refreshAttendance()}}
function searchAttendance(v){attendanceQuery=v;refreshAttendance()}
function changeAttendancePageSize(v){if(['15','30','50','100','all'].includes(v)){attendancePageSize=v;refreshAttendance()}}
function goAttendancePage(n){attendancePage=n;refreshAttendance(false)}
function clearAttendanceFilters(){attendanceMonth='';attendanceStart='';attendanceEnd='';attendanceMethod='';attendanceSlot='';attendanceQuery='';attendancePage=1;admin('attendance')}
function attendanceTabs(active){
 return '<div class="attendance-tabs" role="group" aria-label="Visualização de presenças">'+[['attendance','Histórico de presenças'],['reports','Relatório mensal']].map(([page,label])=>'<button type="button" class="'+(active===page?'go':'')+'" aria-pressed="'+String(active===page)+'" onclick="navigateAdmin(\''+page+'\')">'+label+'</button>').join('')+'</div>';
}
function attendanceContent(){
 const option=(v,label,current)=>'<option value="'+v+'" '+(current===v?'selected':'')+'>'+label+'</option>';
 return panelHeading('Presenças e relatórios','Consulte todo o histórico ou combine mês, período, aluno e treino.',button('Abrir terminal','terminal()','go'))+attendanceTabs('attendance')+
 '<div class="panel-stats" id="attendanceStats"></div><section>'+
 '<div class="attendance-filters"><label class="attendance-search">Buscar por nome<input id="attendanceSearch" type="search" placeholder="Digite o nome do aluno" oninput="searchAttendance(this.value)" autocomplete="off"></label><div class="panel-toolbar attendance-toolbar attendance-period"><label>Mês<input type="month" id="attendanceMonth" value="'+attendanceMonth+'" onchange="changeAttendancePeriod(\'month\',this.value)" aria-label="Mês de referência"></label><label>Data inicial<input type="date" id="attendanceStart" value="'+attendanceStart+'" onchange="changeAttendancePeriod(\'start\',this.value)"></label><label>Data final<input type="date" id="attendanceEnd" value="'+attendanceEnd+'" onchange="changeAttendancePeriod(\'end\',this.value)"></label></div><p class="mini attendance-period-hint">Use o mês, o intervalo de datas ou ambos.</p><p id="attendancePeriodError" class="attendance-period-error" role="status"></p><div class="panel-toolbar attendance-toolbar"><label>Método<select onchange="changeAttendanceMethod(this.value)">'+[['','Todos'],['Facial','Facial'],['CPF','CPF'],['Importado','Importado']].map(([v,l])=>option(v,l,attendanceMethod)).join('')+'</select></label><label>Treino<select onchange="changeAttendanceSlot(this.value)">'+[['','Todos'],['manha','Manhã'],['noite','Noite'],['extra','Extra']].map(([v,l])=>option(v,l,attendanceSlot)).join('')+'</select></label></div><div class="attendance-quick"><button id="attendanceAll" onclick="setAttendancePeriod(\'all\')">Todas as datas</button><button id="attendanceToday" onclick="setAttendancePeriod(\'today\')">Hoje</button><button id="attendanceCurrentMonth" onclick="setAttendancePeriod(\'month\')">Este mês</button>'+button('Limpar filtros','clearAttendanceFilters()')+'</div></div>'+
 '<div class="attendance-list-head"><span id="attendanceCount" class="panel-count" aria-live="polite"></span><label>Por página <select aria-label="Registros por página" onchange="changeAttendancePageSize(this.value)">'+[['15','15'],['30','30'],['50','50'],['100','100'],['all','Todos']].map(([v,l])=>option(v,l,attendancePageSize)).join('')+'</select></label></div>'+
 '<div id="attendanceTable"></div><div class="panel-pagination" id="attendancePagination"></div></section>'
}
function renderAttendance(){
 if(!$('attendanceTable'))return;
 const q=normalized(attendanceQuery||''),names=new Map(db.people.map(p=>[p.id,normalized(String(p.name||''))]));
 const error=attendancePeriodError();$('attendancePeriodError').textContent=error;
 const filtered=db.logs.filter(l=>!error&&(!attendanceMonth||l.day.slice(0,7)===attendanceMonth)&&(!attendanceStart||l.day>=attendanceStart)&&(!attendanceEnd||l.day<=attendanceEnd)&&(!attendanceMethod||l.method===attendanceMethod)&&(!attendanceSlot||(attendanceSlot==='extra'?String(l.sessionId||'').startsWith('extra-'):l.sessionId===attendanceSlot))&&(!q||(names.get(l.id)||'').includes(q))).slice().sort((a,b)=>(b.day+' '+(b.time||'')).localeCompare(a.day+' '+(a.time||''))||studentName(a.id).localeCompare(studentName(b.id),'pt-BR'));
 const size=attendancePageSize==='all'?Math.max(1,filtered.length):Number(attendancePageSize),pages=Math.max(1,Math.ceil(filtered.length/size));attendancePage=Math.max(1,Math.min(attendancePage,pages));
 const start=(attendancePage-1)*size,end=Math.min(start+size,filtered.length);
 $('attendanceStats').innerHTML=stat('Alunos presentes',new Set(filtered.map(l=>l.id)).size)+stat('Presenças em treinos',filtered.length)+stat('Via facial',filtered.filter(l=>l.method==='Facial').length)+stat('Via CPF',filtered.filter(l=>l.method==='CPF').length)+stat('Importadas',filtered.filter(l=>l.method==='Importado').length);
 $('attendanceCount').textContent=filtered.length?'Mostrando '+(start+1)+'–'+end+' de '+filtered.length+' presenças':'0 presenças encontradas';
 $('attendanceTable').innerHTML=tableWrap(['Aluno','Data','Hora','Treino','Método'],presenceRows(filtered.slice(start,end)),'Nenhuma presença para os filtros selecionados.');
 $('attendancePagination').innerHTML='<button '+(attendancePage===1?'disabled ':'')+'onclick="goAttendancePage(1)" aria-label="Primeira página">Primeira</button><button '+(attendancePage===1?'disabled ':'')+'onclick="goAttendancePage('+(attendancePage-1)+')">Anterior</button><span>Página '+attendancePage+' de '+pages+'</span><button '+(attendancePage===pages?'disabled ':'')+'onclick="goAttendancePage('+(attendancePage+1)+')">Próxima</button><button '+(attendancePage===pages?'disabled ':'')+'onclick="goAttendancePage('+pages+')" aria-label="Última página">Última</button>';
 const all=!attendanceMonth&&!attendanceStart&&!attendanceEnd,today=!attendanceMonth&&attendanceStart===date()&&attendanceEnd===date(),currentMonth=attendanceMonth===date().slice(0,7)&&!attendanceStart&&!attendanceEnd;
 for(const [id,active] of [['attendanceAll',all],['attendanceToday',today],['attendanceCurrentMonth',currentMonth]]){$(id).className=active?'go':'';$(id).setAttribute('aria-pressed',String(active))}
 rememberNavigation();

}
function reportIdentifier(p){
 const id=String(p.registrationNo||p.sourceId||'').trim();if(id)return 'ID '+id;
 const cpf=String(p.cpf||'').replace(/\D/g,'');if(cpf.length===11)return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4');
 return p.id?'ID '+String(p.id):'—'
}
function monthlyReport(reference=month){
 const counts=new Map();for(const l of db.logs)if(l.day.slice(0,7)===reference)counts.set(l.id,(counts.get(l.id)||0)+1);
 return db.people.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR')).map(p=>({identifier:reportIdentifier(p),name:p.name,total:counts.get(p.id)||0}))
}
function reportsContent(){
 const records=monthlyReport(),rows=records.map(r=>'<tr><td>'+esc(r.identifier)+'</td><td>'+esc(r.name)+'</td><td><strong>'+r.total+'</strong></td></tr>').join('');
 return panelHeading('Presenças e relatórios','Total de presenças por aluno no mês selecionado.',button('Exportar CSV','csv()','go'))+attendanceTabs('reports')+
 '<section><div class="panel-toolbar"><label>Mês de referência<input id="month" type="month" value="'+month+'" onchange="changeMonth(this.value)"></label></div>'+tableWrap(['ID/CPF','Nome','Presenças'],rows,'Nenhum aluno cadastrado.')+'</section>'
}
function dataContent(){
 return panelHeading('Importação e exportação','Importe planilhas ou gerencie backups da base central.')+
 '<div class="panel-data-grid"><section><h2>Importar alunos</h2><p>Adicione alunos de um arquivo Excel com revisão antes de confirmar.</p>'+button('Importar Excel','openImport()','go')+'</section><section><h2>Importar histórico de presenças</h2><p>Importe a frequência anterior de um relatório Excel com a aba Detalhe.</p>'+button('Importar presenças','openAttendanceImport()','go')+'</section><section><h2>Importar backup</h2><p>Combine registros de um backup protegido com a base atual.</p>'+button('Importar dados antigos','mergePage()')+'</section><section><h2>Exportar backup</h2><p>Baixe uma cópia criptografada dos cadastros e das presenças.</p>'+button('Baixar backup protegido','exportBackupPage()')+'</section></div>'
}
function settingsContent(){
 return panelHeading('Configurações','Gerencie os dispositivos usados para registrar presenças.')+
 '<div class="panel-data-grid"><section><h2>Modo offline neste aparelho</h2><p>Autorize um aparelho da academia para registrar mesmo sem internet. A cópia de identificação fica criptografada neste dispositivo e a autorização vale por até 7 dias desde a última sincronização online.</p><div class="settings-actions">'+button('Preparar uso offline','prepareOfflineTerminal()','go')+button('Desativar modo offline','disableOfflineTerminal()')+'</div></section><section><h2>iPad antigo (iOS 9)</h2><p>Ative uma vez para usar o terminal por CPF, além do painel do professor em aparelhos antigos. Somente o administrador pode ativar.</p><div class="settings-actions">'+button('Ativar terminal antigo','prepareLegacyTerminal()','go')+'<a href="/legacy" target="_blank" rel="noopener">Abrir terminal antigo</a></div></section></div>'
}
function resetAdminFilters(){adminPage="overview";rosterQuery="";rosterPage=1;attendanceMonth="";attendanceStart="";attendanceEnd="";attendanceMethod="";attendanceSlot="";attendanceQuery="";attendancePage=1;attendancePageSize="15";month=date().slice(0,7)}
function admin(page=adminPage){
 const focused=page==="students"&&document.activeElement&&document.activeElement.id==="rosterSearch";
 const attendanceFocused=page==="attendance"&&document.activeElement&&document.activeElement.id==="attendanceSearch";
 if(!db)return cloudLogin();
 if(!adminPages[page])page='overview';adminPage=page;
 const html=page==='students'?rosterContent():page==='attendance'?attendanceContent():page==='reports'?reportsContent():page==='data'?dataContent():page==='settings'?settingsContent():overviewContent();
 view('admin',html);
 if(page==='students'){$('rosterSearch').value=rosterQuery;renderRoster();if(focused)$('rosterSearch').focus()}
 if(page==='attendance'){$('attendanceSearch').value=attendanceQuery;renderAttendance();if(attendanceFocused)$('attendanceSearch').focus()}
 timer=setTimeout(terminal,180000)
}
function changeMonth(s){if(/^\d{4}-\d{2}$/.test(s)){month=s;admin('reports');auditClient('relatorio_consultado',month).catch(e=>msg(e.message))}}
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
 adminPage='students';
 const p=db.people[i];
 if(!p)return admin();activeStudentId=p.id;
 const history=db.logs.filter(l=>l.id===p.id&&l.day.slice(0,7)===month);
 view('profile',button('Voltar aos alunos','admin()')+'<section>'+studentInfo(p,i)+'</section><section><h2>Reconhecimento facial</h2><p>'+(p.face?'Facial cadastrada.':'Facial ainda não cadastrada.')+'</p>'+button(p.face?'Atualizar facial':'Cadastrar facial','enroll('+i+')','go')+button('Testar câmera','camera(-1)')+(p.face?button('Remover facial','removeData('+i+',false)'):'')+'<p>Recurso experimental sem prova de vida. Cadastre apenas com autorização. O CPF funciona sem câmera.</p></section><section><h2>Presença manual</h2><p>'+(p.cpf?'CPF cadastrado · ***.***.***-'+esc(p.cpf.slice(-2)):'CPF pendente. Preencha para liberar a presença manual.')+'</p>'+cpfField()+button(p.cpf?'Atualizar CPF':'Salvar CPF','updateCPF('+i+')','go')+'</section><section><h2>Presenças em '+month.split('-').reverse().join('/')+'</h2>'+(history.length?'<table><tr><th>Dia</th><th>Hora</th><th>Treino</th><th>Método</th></tr>'+history.slice().reverse().map(l=>'<tr><td>'+esc(l.day.slice(-2))+'</td><td>'+esc(l.time)+'</td><td>'+esc(attendanceLabel(l))+'</td><td>'+esc(l.method)+'</td></tr>').join('')+'</table>':'<p>Nenhum registro neste mês.</p>')+'</section>'+button('Excluir aluno','removeData('+i+',true)','danger'));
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
async function csv(){
 try{await auditClient('relatorio_exportado',month);}catch(e){return msg(e.message);}
 const rows=[['ID/CPF','Nome','Presenças'],...monthlyReport().map(r=>[r.identifier,r.name,r.total])];
 download('\uFEFF'+rows.map(r=>r.map(s=>'"'+String(s).replace(/^([\s]*[=+@-])/,"'$1").replace(/"/g,'""')+'"').join(';')).join('\r\n'),'presenca-'+month+'.csv')
}
function terminal(){if(cloudReady||offlineOnly)startSync();if(busy){timer=setTimeout(terminal,400);return}entry='';view('pin','<section class="center"><small>CHECK-IN • JIU-JÍTSU</small><h1>Marque sua presença</h1><p id="activeSession" class="panel-tag good">'+esc(attendanceLabel({sessionId:sessionAt(date(),academyClock().time,db.logs)}))+'</p>'+button('Abrir câmera · reconhecimento facial','camera(-2)','go')+(db.people.some(p=>p.face)?'':'<p class="mini">Nenhuma biometria facial cadastrada ainda. O professor pode cadastrá-la no perfil do aluno.</p>')+'<p>Ou digite os 11 números do seu CPF</p>'+'<div class="dots" id="dots"></div><div class="pad">'+[1,2,3,4,5,6,7,8,9,'⌫',0,'OK'].map((x,i)=>button(x,'tap('+i+')',i===11?'lime':'')).join('')+'</div>'+offlineStatusMarkup()+'</section>');dots();renderOfflineStatus()}
function dots(){$('dots').textContent='●'.repeat(entry.length)+'○'.repeat(11-entry.length)}
function tap(i){
 if(busy)return;
 if(!continuousCamera)stopCam();else if($('status').className==='confirmed'){$('status').className='';$('status').textContent='';}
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
function checkReceipt(p,title,label,pending){
 const name=String(p.name||'Aluno').trim().split(/\s+/)[0]||'Aluno';
 const photo=validPhoto(p.photo)&&p.photo.startsWith('data:image/jpeg;base64,/9j/')?'<img class="check-receipt-photo" src="'+p.photo+'" alt="">':'<span class="check-receipt-icon" aria-hidden="true">✓</span>';
 return '<span class="check-receipt">'+photo+'<span class="check-receipt-copy"><strong>'+esc(title)+'</strong><b>'+esc(name)+'</b><small>'+esc(label)+(pending?' · aguardando sincronização':'')+'</small></span></span>';
}
function check(p,method){return run(async()=>{
 const keepCamera=continuousCamera&&mode==='pin',token=epoch;
 if(!keepCamera)stopCam();
 fails=0;
 const clock=academyClock(),day=clock.day,time=clock.time,sessionId=sessionAt(day,time,db.logs),label=attendanceLabel({sessionId});
 const dup=db.logs.some(l=>l.id===p.id&&l.day===day&&l.sessionId===sessionId);
 let pending=false;
 if(!dup){const mark={id:p.id,day,time,method,sessionId};if(offlinePrepared||offlineOnly)pending=await queueOfflinePresence(mark);else await save({people:db.people,logs:db.logs.concat(mark)})}
 else if(offlinePrepared||offlineOnly)pending=offlinePending.some(e=>e.mark.id===p.id&&e.mark.day===day&&sessionAt(day,e.mark.time,db.logs)===sessionId);
 const confirmation=dup?'Presença já registrada':pending?'Presença registrada no aparelho':'Presença confirmada!';
 if($('activeSession'))$('activeSession').textContent=label;
 if(mode!=='pin'||(keepCamera&&token!==epoch))return;
 if(keepCamera){
  clearTimeout(timer);lastCheckedId=p.id;holdUntil=Date.now()+3000;entry='';dots();
  $('status').className='confirmed';
  $('status').innerHTML=checkReceipt(p,confirmation,label,pending);
  msg('');return
 }
 view('ok','<section class="center check-receipt-panel">'+checkReceipt(p,confirmation,label,pending)+'</section>');timer=setTimeout(terminal,3000)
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
  if(!db.people.some(p=>p.face)){status.textContent='Câmera ativa. Nenhuma facial cadastrada. Use o CPF.';await waitFrame(500);continue}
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
 if(i===-2){entry='';dots();clearTimeout(timer);continuousCamera=true;rememberNavigation()}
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
if(window.addEventListener)window.addEventListener('online',()=>{if(offlineOnly||offlinePending.length)requestOfflineSync()});
try{if(!githubLanding())resumeNavigation()}catch(e){msg('Abra pelo HTTPS em um Safari com armazenamento e criptografia disponíveis.')}

function decodeBytes(b){return typeof TextDecoder==='undefined'?decodeURIComponent(escape(arr(b).map(x=>String.fromCharCode(x)).join(''))):new TextDecoder().decode(b)}
function jabbarPair(){
 if(!db||!Array.isArray(db.people))return null;
 const first=db.people.filter(p=>normalized(String(p.name||''))==='JABBAR'),second=db.people.filter(p=>normalized(String(p.name||''))==='PROF JABBAR');
 return first.length===1&&second.length===1?{first:first[0],second:second[0]}:null;
}
function mergeJabbar(){return run(async()=>{
 if(!cloudReady)return msg('Abra a base central antes de unificar.');
 const pair=jabbarPair();if(!pair)return msg('Cadastros não encontrados ou já unificados.');
 const {first,second}=pair;
 if(first.cpf&&second.cpf&&String(first.cpf).replace(/\D/g,'')!==String(second.cpf).replace(/\D/g,''))return msg('Os CPFs são diferentes. Confira os dois cadastros antes da unificação.');
 if(offlinePending.length)return msg('Sincronize as presenças pendentes antes de unificar.');
 const moved=db.logs.filter(l=>l.id===second.id).length;
 if(!confirm('Manter JABBAR, incluindo o CPF, a foto e a facial atuais. Transferir '+moved+' presença(s) de PROF JABBAR e remover somente o cadastro duplicado? Confirme que outros terminais já sincronizaram.'))return;
 const next=Object.assign({},first);
 for(const k of Object.keys(second)){if(!['id','name','cpf','photo','face','pin','graduations','degrees'].includes(k)&&!next[k]&&second[k])next[k]=second[k]}
 next.graduations=Object.assign({},second.graduations||{},first.graduations||{});
 next.degrees=(first.degrees||[]).concat((second.degrees||[]).filter(d=>!(first.degrees||[]).some(x=>x.belt===d.belt&&String(x.degree)===String(d.degree))));
 const logs=normalizeAttendance(rawAttendance(db.logs).map(l=>l.id===second.id?Object.assign({},l,{id:first.id}):l));
 await save({people:db.people.filter(p=>p.id!==second.id).map(p=>p.id===first.id?next:p),logs});
 admin('students');msg('Cadastros unificados. JABBAR mantido e presenças transferidas.');
})}
