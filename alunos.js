'use strict';
const belts=['Branca','Cinza e branca','Cinza','Cinza e preta','Amarela e branca','Amarela','Amarela e preta','Laranja e branca','Laranja','Laranja e preta','Verde e branca','Verde','Verde e preta','Azul','Roxa','Marrom','Preta','Vermelha e preta','Vermelha e branca','Vermelha'];
const ufs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const fields=[['name','Nome completo','text',100],['phone','Telefone / WhatsApp','tel',24],['email','E-mail','email',120],['cep','CEP','text',9],['street','Logradouro','text',120],['number','Número','text',12],['complement','Complemento','text',80],['district','Bairro','text',80],['city','Cidade','text',80],['startDate','Data de início','date',10]];
let photoDraft='',photoLoading=false,photoRevision=0;
function validPhoto(s){return typeof s==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=34000}
function photoMarkup(p,editing){
 return '<div class="avatar" id="'+(editing?'photoPreview':'profilePhoto')+'">'+(validPhoto(p.photo)?'<img alt="Foto do aluno" src="'+p.photo+'">':'<span>Sem foto</span>')+'</div>'
}
function labelInput(key){
 const f=fields.find(x=>x[0]===key);
 return '<label>'+f[1]+'<input id="'+f[0]+'" type="'+f[2]+'" maxlength="'+f[3]+'" autocomplete="off" '+(key==='cep'?'inputmode="numeric" placeholder="00000-000"':'')+'></label>'
}
function selectField(id,label,options){
 return '<label>'+label+'<select id="'+id+'"><option value="">Não informado</option>'+options.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label>'
}
function studentForm(i){
 if(busy)return;
 const p=i<0?{}:db.people[i];if(!p)return admin();
 photoDraft=validPhoto(p.photo)?p.photo:'';photoLoading=false;photoRevision++;
 view('studentForm',button('Cancelar',i<0?'admin()':'profile('+i+')')+'<div oninput="resetStudentTimer()"><h1>'+(i<0?'Novo aluno':'Editar cadastro')+'</h1><section><h2>Dados pessoais</h2><div class="formphoto">'+photoMarkup(p,true)+'<div><label>Foto do aluno<input id="photoFile" type="file" accept="image/*" onchange="loadStudentPhoto(this)"></label><label class="capture-label">Tirar foto<input id="photoCamera" type="file" accept="image/*" capture="user" onchange="loadStudentPhoto(this)"></label>'+button('Remover foto','clearStudentPhoto()')+'<p class="mini">A foto fica no aparelho. O cadastro facial é separado.</p></div></div>'+labelInput('name')+cpfField()+'<div class="fieldgrid">'+labelInput('phone')+labelInput('email')+'</div></section><section><h2>Endereço</h2><div class="fieldgrid">'+labelInput('cep')+labelInput('street')+labelInput('number')+labelInput('complement')+labelInput('district')+labelInput('city')+selectField('uf','Estado',ufs)+'</div></section><section><h2>Jiu-jítsu</h2><div class="fieldgrid">'+selectField('belt','Faixa atual',belts)+labelInput('startDate')+'</div><details open><summary>Histórico de graduações por faixa</summary><p class="mini">Preencha as datas conhecidas. Campos vazios ficam sem registro.</p><div class="beltgrid">'+belts.map((b,j)=>'<label>'+esc(b)+'<input id="grad'+j+'" type="date"></label>').join('')+'</div></details></section><div class="save-student">'+button('Salvar cadastro','saveStudent('+i+')','go')+'</div></div>');
 fields.forEach(f=>{$(f[0]).value=(p[f[0]]||'')});$('code').value=p.cpf||'';$('uf').value=p.uf||'';$('belt').value=p.belt||'';
 const grad=p.graduations||{};belts.forEach((b,j)=>{$('grad'+j).value=grad[b]||''});
 resetStudentTimer()
}
function resetStudentTimer(){clearTimeout(timer);timer=setTimeout(()=>{if(busy)resetStudentTimer();else terminal()},300000)}
function studentDate(s,label){
 if(!s)return '';
 const d=new Date(s+'T12:00:00');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||isNaN(d.getTime())||d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())!==s||s>date())throw Error(label+': informe uma data válida, até hoje.');
 return s
}
function saveStudent(i){return run(async()=>{
 if(mode!=='studentForm')return;
 if(photoLoading)return msg('Aguarde carregar a foto.');
 const old=i<0?{}:db.people[i];if(!old)return admin();
 const info={};
 fields.forEach(f=>{let v=$(f[0]).value.trim();if(v.length>f[3])throw Error(f[1]+': texto muito longo.');info[f[0]]=v});
 if(!info.name)return msg('Informe o nome do aluno.');
 const cpf=$('code').value.trim();
 // A base importada pode ser completada aos poucos; não apagar um CPF por engano.
 info.cpf=cpf?readCPF(i):old.cpf||'';
 if(i<0&&!info.cpf)return msg('Informe o CPF do aluno.');
 if(info.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.email))throw Error('Informe um e-mail válido.');
 if(info.phone&&!/^[+()\d\s.-]+$/.test(info.phone))throw Error('Confira o telefone.');
 if(info.cep&&!/^\d{5}-?\d{3}$/.test(info.cep))throw Error('Informe um CEP com oito dígitos.');
 info.startDate=studentDate(info.startDate,'Data de início');
 info.belt=$('belt').value;info.uf=$('uf').value;
 if(info.belt&&!belts.includes(info.belt))throw Error('Selecione a faixa atual.');
 if(info.uf&&!ufs.includes(info.uf))throw Error('Selecione o estado.');
 info.graduations={};belts.forEach((b,j)=>{const d=studentDate($('grad'+j).value,'Graduação '+b);if(d)info.graduations[b]=d});
 info.photo=validPhoto(photoDraft)?photoDraft:'';
 const updated=Object.assign({},old,info);if(i<0)updated.id=rand(16).join('-');delete updated.pin;
 const people=i<0?db.people.concat(updated):db.people.map((p,j)=>j===i?updated:p);
 await save({people,logs:db.logs});profile(i<0?people.length-1:i);msg('Cadastro salvo.')
})}
function clearStudentPhoto(){photoRevision++;photoLoading=false;photoDraft='';$('photoPreview').innerHTML='<span>Sem foto</span>';$('photoFile').value='';$('photoCamera').value=''}
function loadStudentPhoto(input){
 const f=input.files[0],token=epoch;if(!f)return;
 if(f.size>16000000)return msg('Escolha uma imagem de até 16 MB.');
 if(f.type&&!/^image\//.test(f.type))return msg('Escolha uma imagem.');
 const version=++photoRevision;photoLoading=true;msg('');resetStudentTimer();
 const url=URL.createObjectURL(f),image=new Image();
 const active=()=>mode==='studentForm'&&epoch===token&&version===photoRevision&&document.getElementById(input.id)===input&&input.files[0]===f;
 image.onload=()=>{
  URL.revokeObjectURL(url);if(!active())return;
  try{
   let c=document.createElement('canvas'),side=Math.min(image.width,image.height);if(!side)throw Error('Imagem vazia.');
   c.width=c.height=320;let ctx=c.getContext('2d');ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,320,320);
   let data=c.toDataURL('image/jpeg',0.70);
   if(!validPhoto(data)){ctx.clearRect(0,0,320,320);c.width=c.height=240;ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,240,240);data=c.toDataURL('image/jpeg',0.55)}
   if(!validPhoto(data))throw Error('Foto muito grande após redução. Escolha outra.');
   photoDraft=data;$('photoPreview').innerHTML='<img alt="Foto do aluno" src="'+data+'">';
  }catch(e){msg(e.message||'Falha ao preparar a imagem.')}finally{photoLoading=false}
 };
 image.onerror=()=>{URL.revokeObjectURL(url);if(active()){photoLoading=false;msg('Não foi possível ler a foto. Utilize JPG ou PNG.')}};
 image.src=url
}
function brDate(v){return v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('/'):'Não informado'}
function studentInfo(p,i){
 const grad=p.graduations||{},items=belts.filter(b=>grad[b]).map(b=>'<tr><td>'+esc(b)+'</td><td>'+esc(brDate(grad[b]))+'</td></tr>').join('');
 const address=[p.street,p.number,p.complement,p.district,p.city,p.uf,p.cep].filter(Boolean).join(' · ');
 return '<div class="profilehead">'+photoMarkup(p,false)+'<div><small>PERFIL DO ALUNO'+(p.sourceId?' · ID '+esc(p.sourceId):'')+'</small><h1>'+esc(p.name)+'</h1><span class="belt-label">'+esc(p.belt?'Faixa '+p.belt:'Faixa não informada')+'</span></div></div>'+button('Editar cadastro completo','studentForm('+i+')','go')+'<dl class="info"><dt>Telefone</dt><dd>'+esc(p.phone||'Não informado')+'</dd><dt>E-mail</dt><dd>'+esc(p.email||'Não informado')+'</dd><dt>Endereço</dt><dd>'+esc(address||'Não informado')+'</dd><dt>Data de início</dt><dd>'+esc(brDate(p.startDate))+'</dd></dl><h2>Histórico de graduações</h2>'+(items?'<table><tr><th>Faixa</th><th>Data</th></tr>'+items+'</table>':'<p>Nenhuma data cadastrada.</p>')
}
