(function(w){
 'use strict';
 var ui=w.tatameLegacy,base=null,tab='overview',generation=0,active=false,working=false,idle=null,absolute=null,edit=null,page=0,searchTimer=null,peopleSorted=[],logsSorted=[],namesById=Object.create(null);
 var belts=['Branca','Cinza e branca','Cinza','Cinza e preta','Amarela e branca','Amarela','Amarela e preta','Laranja e branca','Laranja','Laranja e preta','Verde e branca','Verde','Verde e preta','Azul','Roxa','Marrom','Preta','Vermelha e preta','Vermelha e branca','Vermelha'];
 var fields=[['name','Nome completo','text',100],['cpf','CPF','tel',14],['phone','Celular / WhatsApp','tel',24],['landline','Telefone fixo','tel',24],['birthDate','Data de nascimento','date',10],['rg','RG','text',24],['email','E-mail','email',120],['fpjjNo','N.º F.P.J.J.','text',35],['fpjjYear','Ano F.P.J.J.','text',4],['registrationNo','N.º de cadastro','text',30],['instructor','Professor / Instrutor','text',100],['academyStart','Início na Evolution Team','date',10],['startDate','Início no jiu-jítsu','date',10],['cep','CEP','text',9],['street','Logradouro','text',120],['number','Número','text',12],['complement','Complemento','text',80],['district','Bairro','text',80],['city','Cidade','text',80],['medication','Medicamentos (opcional)','text',500]];
 function el(id){return document.getElementById(id);}
 function escapeHtml(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
 function fmt(v){return String(v||'').split('-').reverse().join('/');}
 function sorted(rows){return rows.slice().sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''));});}
 function name(id){return namesById[id]||'Aluno';}
 function indexBase(r){
  base=r;namesById=Object.create(null);
  r.people.forEach(function(p){namesById[p.id]=p.name;});
  peopleSorted=sorted(r.people);
  logsSorted=r.logs.slice().sort(function(a,b){var x=b.day+b.time,y=a.day+a.time;return x>y?1:x<y?-1:0;});
 }
 function set(html){clearTimeout(searchTimer);el('adminContent').innerHTML=html;}
 function btn(text,action){return '<button type="button" data-action="'+action+'">'+escapeHtml(text)+'</button>';}
 function table(headers,rows){return '<div class="tablewrap"><table><thead><tr>'+headers.map(function(h){return '<th>'+escapeHtml(h)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';}
 function row(values){return '<tr>'+values.map(function(v){return '<td>'+escapeHtml(v)+'</td>';}).join('')+'</tr>';}
 function stat(label,value){return '<div class="stat">'+escapeHtml(label)+'<strong>'+escapeHtml(value)+'</strong></div>';}
 function touch(){if(!active)return;clearTimeout(idle);idle=setTimeout(function(){leave('Painel bloqueado por inatividade.');},300000);}
 function wipe(){el('legacyLogo').disabled=true;active=false;generation++;working=false;base=null;peopleSorted=[];logsSorted=[];namesById=Object.create(null);edit=null;clearTimeout(idle);clearTimeout(absolute);set('');el('adminPassword').value='';el('adminUser').value='';}
 function leave(message){wipe();ui.request('admin/logout','POST',{},function(){});ui.start();if(message)setTimeout(function(){ui.notice(message);},500);}
 function enter(){if(ui.isBusy())return;wipe();ui.reset();ui.notice('');ui.show('adminAuth');}
 function call(path,method,data,done){
  if(working)return;working=true;var ticket=generation;
  ui.request('admin/'+path,method,data,function(err,r,status){
   if(ticket!==generation)return;working=false;
   if(err){if(status===401&&active){wipe();ui.show('adminAuth');}ui.notice(err);return;}
   touch();done(r);
  });
 }
 function load(next){ui.notice('Atualizando base...');call('read','GET',null,function(r){indexBase(r);ui.notice('');showTab(next||tab);});}
 function showTab(next){
  if(!base||!active)return;el('legacyLogo').disabled=false;edit=null;tab=next;page=0;touch();
  var items=el('adminNav').getElementsByTagName('button'),i;for(i=0;i<items.length;i++)items[i].className=items[i].getAttribute('data-tab')===(tab==='reports'?'attendance':tab)?'active':'';
  if(tab==='overview'){
   var today=base.logs.filter(function(l){return l.day===base.today;}),ids=Object.create(null);today.forEach(function(l){ids[l.id]=true;});
   set('<h2>Visão geral</h2><div class="stats">'+stat('Alunos cadastrados',base.people.length)+stat('Presentes hoje',Object.keys(ids).length)+stat('Presenças hoje',today.length)+stat('Faciais cadastradas',base.people.filter(function(p){return p.hasFace;}).length)+'</div><h2>Últimas presenças</h2>'+table(['Aluno','Data','Hora','Método'],logsSorted.slice(0,10).map(function(l){return row([name(l.id),fmt(l.day),l.time,l.method]);})));
  }else if(tab==='students'){
   set('<h2>Alunos</h2>'+btn('Novo aluno','new')+(base.people.filter(function(p){return String(p.name).trim().toUpperCase()==='JABBAR';}).length===1&&base.people.filter(function(p){return String(p.name).trim().toUpperCase()==='PROF JABBAR';}).length===1?btn('Unificar Jabbar / Prof Jabbar','mergeJabbar'):'')+'<label>Buscar nome, CPF ou ID<input id="studentSearch" type="search"></label><div id="studentRows"></div>');el('studentSearch').oninput=function(){page=0;clearTimeout(searchTimer);searchTimer=setTimeout(function(){if(active&&tab==='students'&&el('studentSearch'))students();},100);};students();
  }else if(tab==='attendance'){
   set('<h2>Presenças e relatórios</h2>'+btn('Relatório mensal','goReports')+'<h3>Histórico de presenças</h3><label>Buscar aluno<input id="attName" type="search"></label><div class="admin-grid"><label>Mês (AAAA-MM)<input id="attMonth" type="month" placeholder="AAAA-MM"></label><label>Data inicial<input type="date" id="attStart" placeholder="AAAA-MM-DD"></label><label>Data final<input type="date" id="attEnd" placeholder="AAAA-MM-DD"></label><label>Método<select id="attMethod"><option value="">Todos</option><option>CPF</option><option>Facial</option><option>Importado</option></select></label><label>Treino<select id="attSlot"><option value="">Todos</option><option value="manha">Manhã</option><option value="noite">Noite</option><option value="extra">Extra</option></select></label></div>'+btn('Filtrar','filter')+btn('Limpar','clearFilters')+'<div id="attendanceRows"></div>');attendance();
  }else if(tab==='reports'){
   set('<h2>Presenças e relatórios</h2>'+btn('Histórico de presenças','goAttendance')+'<h3>Relatório mensal</h3><label>Mês (AAAA-MM)<input id="reportMonth" type="month" placeholder="AAAA-MM" value="'+escapeHtml(base.today.slice(0,7))+'"></label>'+btn('Consultar','report')+btn('Exportar CSV','csv')+'<div id="reportRows"></div><div id="csvArea"></div>');report();
  }else{
   set('<h2>Importação e exportação</h2><p>A importação de planilhas e a gestão de backups protegidos estão disponíveis no sistema completo em um computador ou dispositivo moderno.</p><a href="/">Sistema completo</a>');
  }
 }
 function pager(total){return '<p class="muted">'+total+' registros · página '+(page+1)+' de '+Math.max(1,Math.ceil(total/20))+'</p>'+btn('Anterior','prev')+btn('Próxima','next');}
 function students(){
  var q=el('studentSearch').value.toLowerCase(),rows=peopleSorted.filter(function(p){return (p.name+' '+p.cpf+' '+p.registrationNo).toLowerCase().indexOf(q)>=0;});
  page=Math.max(0,Math.min(page,Math.ceil(rows.length/20)-1));
  el('studentRows').innerHTML=table(['Aluno','Faixa','Facial',''],rows.slice(page*20,page*20+20).map(function(p){return '<tr><td>'+escapeHtml(p.name)+'</td><td>'+escapeHtml(p.belt)+'</td><td>'+(p.hasFace?'Sim':'Não')+'</td><td><button type="button" data-student="'+escapeHtml(p.id)+'">Editar</button></td></tr>';}))+pager(rows.length);
 }
 function attendance(){
  var q=el('attName').value.toLowerCase(),month=el('attMonth').value,start=el('attStart').value,end=el('attEnd').value,method=el('attMethod').value,slot=el('attSlot').value;
  if(start&&end&&start>end){ui.notice('A data inicial deve ser anterior ou igual à final.');return;}
  var rows=logsSorted.filter(function(l){return (!month||l.day.slice(0,7)===month)&&(!start||l.day>=start)&&(!end||l.day<=end)&&(!method||l.method===method)&&(!slot||(slot==='extra'?String(l.sessionId).indexOf('extra-')===0:l.sessionId===slot))&&(!q||name(l.id).toLowerCase().indexOf(q)>=0);});
  page=Math.max(0,Math.min(page,Math.ceil(rows.length/20)-1));
  el('attendanceRows').innerHTML=table(['Aluno','Data','Hora','Treino','Método'],rows.slice(page*20,page*20+20).map(function(l){return row([name(l.id),fmt(l.day),l.time,l.session,l.method]);}))+pager(rows.length);
 }
 function reportData(){var month=el('reportMonth').value;if(!/^\d{4}-\d{2}$/.test(month)){ui.notice('Informe um mês válido (AAAA-MM).');return null;}var counts=Object.create(null);base.logs.forEach(function(l){if(l.day.slice(0,7)===month)counts[l.id]=(counts[l.id]||0)+1;});return peopleSorted.map(function(p){return [p.registrationNo||p.cpf||p.id,p.name,counts[p.id]||0];});}
 function report(){var rows=reportData();if(rows){el('reportRows').innerHTML=table(['ID/CPF','Nome','Presenças'],rows.map(row));ui.request('admin/audit','POST',{action:'relatorio_consultado',detail:el('reportMonth').value},function(err){if(err)ui.notice(err);});}}
 function csv(){var rows=reportData();if(!rows)return;ui.request('admin/audit','POST',{action:'relatorio_exportado',detail:el('reportMonth').value},function(err){if(err)ui.notice(err);});function cell(v){var s=String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
  var value=[['ID/CPF','Nome','Presenças']].concat(rows).map(function(r){return r.map(cell).join(';');}).join('\r\n'),area=el('csvArea');area.innerHTML='<p>Se o download não funcionar no iOS 9, selecione e copie o conteúdo.</p><textarea id="csvText" rows="6" readonly></textarea><a id="csvLink">Baixar CSV</a>';el('csvText').value=value;el('csvLink').href='data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeff'+value);el('csvLink').setAttribute('download','presenca-'+el('reportMonth').value+'.csv');
 }
 function select(id,label,opts,current){return '<label>'+escapeHtml(label)+'<select id="'+id+'"><option value="">Não informado</option>'+opts.map(function(v){return '<option value="'+escapeHtml(v)+'"'+(String(v)===String(current)?' selected':'')+'>'+escapeHtml(v)+'</option>';}).join('')+'</select></label>';}
 function input(id,label,type,max,value){return '<label>'+escapeHtml(label)+'<input id="'+id+'" type="'+type+'" maxlength="'+max+'" value="'+escapeHtml(value)+'" autocomplete="off"'+(type==='date'?' placeholder="AAAA-MM-DD"':'')+'></label>';}
 function openStudent(id){if(id){call('detail','POST',{id:id},function(r){drawForm(r.student,r.version);});}else drawForm({id:'',instructor:'Jabbar',graduations:{},degrees:[]},'');}
 function degreeRow(d){var div=document.createElement('div');div.className='degreeRow';div.innerHTML=select('','Faixa',belts,d.belt)+select('','Grau',['1','2','3','4','5','6','7','8','9','10'],d.degree)+input('','Data','date',10,d.date)+btn('Remover','removeDegree');el('degreeRows').appendChild(div);}
 function drawForm(p,version){
  edit={id:p.id,version:version,photo:p.photo||'',face:null,hasFace:p.hasFace};
  set('<h2>'+(p.id?'Editar aluno':'Novo aluno')+'</h2>'+btn('Voltar','backStudents')+'<form id="studentForm" autocomplete="off"><div id="studentPhoto"></div><label class="capture">Foto do cadastro<input type="file" accept="image/*" capture="user" id="studentPhotoFile"></label>'+btn('Remover foto','removePhoto')+'<div id="enrollPreview"></div><p class="muted">Para a facial, aproxime o rosto, fique de frente e use boa luz. A foto de análise não é enviada ao servidor.</p><p id="faceState">'+(p.hasFace?'Facial cadastrada':'Facial pendente')+'</p><label class="capture">Cadastrar / atualizar facial<input type="file" accept="image/*" capture="user" id="enrollPhoto"></label><button type="button" id="saveFaceNow" class="primary hide">Salvar cadastro e facial</button><h2>Dados pessoais e ficha</h2><div class="admin-grid">'+fields.map(function(f){return input('f_'+f[0],f[1],f[2],f[3],p[f[0]]);}).join('')+select('f_uf','Estado','AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '),p.uf)+select('f_bloodType','Tipo sanguíneo',['A+','A-','B+','B-','AB+','AB-','O+','O-','Não sei'],p.bloodType)+select('f_belt','Faixa atual',belts,p.belt)+select('f_currentDegree','Grau atual',['0','1','2','3','4','5','6','7','8','9','10'],p.currentDegree)+'</div><h2>Graduações por faixa</h2><div class="admin-grid">'+belts.map(function(b,i){return input('grad_'+i,b,'date',10,(p.graduations||{})[b]);}).join('')+'</div><h2>Trocas de graus</h2><div id="degreeRows"></div>'+btn('Adicionar grau','addDegree')+'<p>Mensalidade: dia 10.</p><button class="primary" type="submit">Salvar cadastro</button></form>');
  (p.degrees||[]).forEach(degreeRow);photoPreview();
  el('studentPhotoFile').onchange=function(){var file=this.files&&this.files[0];this.value='';if(!file||working)return;var ticket=generation,original=edit;working=true;w.tatameFace.thumbnail(file).then(function(photo){if(ticket!==generation||edit!==original)return;working=false;edit.photo=photo;photoPreview();},function(e){if(ticket!==generation)return;working=false;ui.notice(e.message);});};
  el('enrollPhoto').onclick=function(){if(!working)w.tatameFace.prepare();};
  el('enrollPhoto').onchange=function(){var file=this.files&&this.files[0];this.value='';if(!file||working||!w.confirm('Confirma autorização do aluno para cadastrar a facial?'))return;var ticket=generation,original=edit;edit.face=null;el('enrollPreview').innerHTML='';el('saveFaceNow').className='primary hide';el('faceState').textContent=edit.hasFace?'Facial cadastrada · nova tentativa':'Facial pendente';working=true;try{w.tatameFace.recognize(file,function(s){if(ticket===generation&&edit===original)ui.notice(s);},function(photo){if(ticket===generation&&edit===original){el("enrollPreview").innerHTML="<img alt=\"Prévia do rosto para cadastro\" src=\""+escapeHtml(photo)+"\">";}},function(){return ticket===generation&&edit===original;}).then(function(vec){if(ticket!==generation||edit!==original)return;working=false;edit.face=vec;el('faceState').textContent='Facial pronta para salvar';el('saveFaceNow').className='primary';ui.notice('Facial capturada. Salve o cadastro.',true);},function(e){if(ticket!==generation)return;working=false;ui.notice(e.message||'Reconhecimento indisponível.');});}catch(e){working=false;ui.notice(e.message);}};
  el('saveFaceNow').onclick=saveStudent;
  el('studentForm').onsubmit=function(e){if(e)e.preventDefault();saveStudent();return false;};
 }
 function photoPreview(){el('studentPhoto').innerHTML=edit.photo?'<img alt="Foto do aluno" src="'+escapeHtml(edit.photo)+'">':'<p>Sem foto de cadastro</p>';}
 function saveStudent(){
  if(!edit||working)return;var values={graduations:{},degrees:[],photo:edit.photo},i,rows;
  fields.forEach(function(f){values[f[0]]=el('f_'+f[0]).value;});['uf','bloodType','belt','currentDegree'].forEach(function(k){values[k]=el('f_'+k).value;});
  belts.forEach(function(b,i){var v=el('grad_'+i).value;if(v)values.graduations[b]=v;});
  rows=el('degreeRows').getElementsByClassName('degreeRow');for(i=0;i<rows.length;i++){var selects=rows[i].getElementsByTagName('select'),date=rows[i].getElementsByTagName('input')[0].value;values.degrees.push({belt:selects[0].value,degree:selects[1].value,date:date});}
  if(edit.face)values.face=edit.face;
  ui.notice('Salvando cadastro...');call('save','POST',{id:edit.id,version:edit.version,student:values},function(){load('students');ui.notice('Cadastro salvo.',true);});
 }
 el('adminFromLogin').onclick=el('adminFromTerminal').onclick=enter;
 el('adminBack').onclick=function(){if(!working){wipe();ui.start();}};
 el('adminExit').onclick=function(){leave();};
 el('adminRefresh').onclick=function(){if(!working){if(edit&&!w.confirm('Descartar alterações ainda não salvas?'))return;load(tab);}};
 el('adminLogin').onsubmit=function(e){if(e)e.preventDefault();var user=el('adminUser').value,pw=el('adminPassword').value;el('adminPassword').value='';if(!user||!pw){ui.notice('Informe usuário e senha.');return false;}ui.notice('Verificando acesso...');call('login','POST',{username:user,password:pw},function(){active=true;absolute=setTimeout(function(){leave('Sessão administrativa expirada.');},900000);ui.show('adminPanel');load('overview');});return false;};
 el('legacyLogo').onclick=function(){if(active&&base&&!working&&(!edit||w.confirm('Descartar alterações ainda não salvas?')))showTab('overview');};
 el('adminNav').onclick=function(e){var t=(e.target||e.srcElement).getAttribute('data-tab');if(t&&!working&&(!edit||w.confirm('Descartar alterações ainda não salvas?')))showTab(t);};
 el('adminContent').onclick=function(e){
  if(working)return;var node=e.target||e.srcElement,action=node.getAttribute('data-action'),student=node.getAttribute('data-student');touch();
  if(student){openStudent(student);return;}if(action==='mergeJabbar'){if(w.confirm('Manter JABBAR com CPF, foto e facial atuais, transferir presenças de PROF JABBAR e remover somente o duplicado? Confirme que os outros aparelhos sincronizaram.'))call('merge-jabbar','POST',{confirmed:true},function(){load('students');});}else if(action==='new')openStudent('');else if(action==='backStudents'){if(w.confirm('Voltar sem salvar?'))showTab('students');}else if(action==='prev'||action==='next'){page+=action==='prev'?-1:1;if(tab==='students')students();else attendance();}else if(action==='filter'){page=0;attendance();}else if(action==='clearFilters'){showTab('attendance');}else if(action==='report')report();else if(action==='csv')csv();else if(action==='goReports')showTab('reports');else if(action==='goAttendance')showTab('attendance');else if(action==='addDegree')degreeRow({});else if(action==='removeDegree'){var p=node.parentNode;if(p.className==='degreeRow')p.parentNode.removeChild(p);}else if(action==='removePhoto'){edit.photo='';photoPreview();}
 };
 document.addEventListener('click',touch);document.addEventListener('input',touch);
 // Returning to a shared kiosk never exposes the private form after the browser was hidden.
 w.addEventListener('pagehide',function(){if(active){wipe();ui.show('auth');}});
 // The native camera picker may temporarily hide Safari; keep the form until the idle timeout.
}(window));
