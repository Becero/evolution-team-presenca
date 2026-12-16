'use strict';
const belts=['Branca','Cinza e branca','Cinza','Cinza e preta','Amarela e branca','Amarela','Amarela e preta','Laranja e branca','Laranja','Laranja e preta','Verde e branca','Verde','Verde e preta','Azul','Roxa','Marrom','Preta','Vermelha e preta','Vermelha e branca','Vermelha'];
const ufs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const fields=[['name','Nome completo','text',100],['phone','Telefone celular / WhatsApp','tel',24],['landline','Telefone fixo','tel',24],['birthDate','Data de nascimento','date',10],['rg','RG','text',24],['fpjjNo','N.º F.P.J.J.','text',35],['fpjjYear','Ano F.P.J.J.','text',4],['registrationNo','N.º de cadastro','text',30],['instructor','Professor / Instrutor','text',100],['academyStart','Início na Evolution Team','date',10],['medication','Medicamento(s) informado(s)','text',500],['email','E-mail','email',120],['cep','CEP','text',9],['street','Logradouro','text',120],['number','Número','text',12],['complement','Complemento','text',80],['district','Bairro','text',80],['city','Cidade','text',80],['startDate','Início no jiu-jítsu (qualquer academia)','date',10]];
const bloodTypes=['A+','A-','B+','B-','AB+','AB-','O+','O-','Não sei'];
const gradeOptions=['0','1','2','3','4','5','6','7','8','9','10'];
let photoDraft='',photoLoading=false,photoRevision=0,degreeKeys=[],degreeSerial=0,photoCaptureOpen=false;
function validPhoto(s){return typeof s==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=34000}
function photoMarkup(p,editing){
 return '<div class="avatar" id="'+(editing?'photoPreview':'profilePhoto')+'">'+(validPhoto(p.photo)?'<img alt="Foto do aluno" src="'+p.photo+'">':'<span>Sem foto</span>')+'</div>'
}
function labelInput(key){
 const f=fields.find(x=>x[0]===key);
 if(key==='medication')return '<label>'+f[1]+'<textarea id="medication" maxlength="500" rows="3" autocomplete="off"></textarea></label>';
 return '<label>'+f[1]+'<input id="'+f[0]+'" type="'+f[2]+'" maxlength="'+f[3]+'" autocomplete="off" '+(key==='cep'?'inputmode="numeric" placeholder="00000-000"':'')+'></label>'
}
function selectField(id,label,options){
 return '<label>'+label+'<select id="'+id+'"><option value="">Não informado</option>'+options.map(x=>'<option>'+esc(x)+'</option>').join('')+'</select></label>'
}
function studentForm(i){
 adminPage="students";
 if(busy)return;
 const p=i<0?{}:db.people[i];if(!p)return admin();activeStudentId=i<0?null:p.id;
 photoDraft=validPhoto(p.photo)?p.photo:'';photoLoading=false;photoRevision++;
 view('studentForm',button('Cancelar',i<0?'admin()':'profile('+i+')')+'<div oninput="resetStudentTimer()"><small>EVOLUTION TEAM · JIU-JÍTSU</small><h1>'+(i<0?'Ficha de cadastro':'Editar ficha de cadastro')+'</h1><section><h2>Identificação</h2><div class="fieldgrid">'+labelInput('fpjjNo')+labelInput('fpjjYear')+labelInput('registrationNo')+'</div></section><section><h2>Dados pessoais</h2><div class="formphoto">'+photoMarkup(p,true)+'<div><label>Foto do aluno<input id="photoFile" type="file" accept="image/*" onchange="loadStudentPhoto(this)"></label>'+button('Abrir câmera','openPhotoCamera()','go')+button('Remover foto','clearStudentPhoto()')+'<p class="mini">A foto integra o cadastro na base protegida. O cadastro facial é separado.</p></div></div><div id="photoCameraPanel" class="photo-camera-panel" hidden><video id="photoVideo" autoplay muted playsinline webkit-playsinline></video><p id="photoStatus" role="status">Aguardando câmera…</p><button id="shootPhoto" class="go" onclick="captureStudentPhoto()" disabled>Tirar foto</button>'+button('Fechar câmera','closePhotoCamera()')+'</div>'+labelInput('name')+'<div class="fieldgrid">'+labelInput('birthDate')+labelInput('rg')+cpfField()+labelInput('phone')+labelInput('landline')+labelInput('email')+'</div></section><section><h2>Endereço</h2><div class="fieldgrid">'+labelInput('cep')+labelInput('street')+labelInput('number')+labelInput('complement')+labelInput('district')+labelInput('city')+selectField('uf','Estado',ufs)+'</div></section><section><h2>Saúde</h2><p class="mini">Preenchimento opcional. Informações fornecidas pelo aluno para consulta autorizada do professor.</p><div class="fieldgrid">'+selectField('bloodType','Tipo sanguíneo',bloodTypes)+labelInput('medication')+'</div></section><section><h2>Jiu-jítsu</h2><div class="fieldgrid">'+labelInput('instructor')+labelInput('academyStart')+labelInput('startDate')+selectField('belt','Faixa atual',belts)+selectField('currentDegree','Grau atual',gradeOptions)+'</div><details open><summary>Histórico de graduações por faixa</summary><p class="mini">Preencha as datas conhecidas. Campos vazios ficam sem registro.</p><div class="beltgrid">'+belts.map((b,j)=>'<label>'+esc(b)+'<input id="grad'+j+'" type="date"></label>').join('')+'</div></details><h2>Trocas de graus</h2><p class="mini">Registre a faixa, o grau recebido e a data de cada promoção.</p><div id="degrees"></div>'+button('Adicionar grau','appendDegree()')+'</section><section><h2>Mensalidade</h2><p>Pagamento todo dia <strong>10</strong>, conforme ficha da academia.</p></section><div class="save-student">'+button('Salvar cadastro','saveStudent('+i+')','go')+'</div></div>');
 fields.forEach(f=>{$(f[0]).value=(p[f[0]]||'')});$('code').value=p.cpf||'';$('uf').value=p.uf||'';$('belt').value=p.belt||'';
 $('registrationNo').value=p.registrationNo||p.sourceId||'';
 $('instructor').value=p.instructor||'Jabbar';
 $('bloodType').value=p.bloodType||'';$('currentDegree').value=p.currentDegree==null?'':String(p.currentDegree);
 degreeKeys=[];degreeSerial=0;(p.degrees||[]).forEach(d=>appendDegree(d));
 const grad=p.graduations||{};belts.forEach((b,j)=>{$('grad'+j).value=grad[b]||''});
 resetStudentTimer()
}
function appendDegree(record){
 const d=record||{},k=degreeSerial++;
 degreeKeys.push(k);
 const area=$('degrees');
 area.insertAdjacentHTML('beforeend','<div class="degree-entry" id="degreeRow'+k+'"><div class="fieldgrid">'+selectField('degreeBelt'+k,'Faixa',belts)+selectField('degreeValue'+k,'Grau recebido',gradeOptions.slice(1))+'<label>Data do grau<input type="date" id="degreeDate'+k+'"></label></div>'+button('Remover registro','removeDegree('+k+')','danger')+'</div>');
 $('degreeBelt'+k).value=d.belt||$('belt').value||'';$('degreeValue'+k).value=d.degree==null?'':String(d.degree);$('degreeDate'+k).value=d.date||'';resetStudentTimer()
}
function removeDegree(k){degreeKeys=degreeKeys.filter(x=>x!==k);$('degreeRow'+k).remove();resetStudentTimer()}
function readDegrees(){
 const out=[];
 for(const k of degreeKeys){
  const belt=$('degreeBelt'+k).value,degree=$('degreeValue'+k).value,dateValue=$('degreeDate'+k).value;
  if(!belt&&!degree&&!dateValue)continue;
  if(!belts.includes(belt)||!gradeOptions.slice(1).includes(degree)||!dateValue)throw Error('Preencha faixa, grau e data de cada troca de grau.');
  const d=studentDate(dateValue,'Data do grau');
  if(out.some(x=>x.belt===belt&&x.degree===degree))throw Error('Grau repetido na faixa '+belt+'.');
  out.push({belt,degree,date:d})
 }
 return out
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
 if(photoCaptureOpen)return msg('Tire a foto ou feche a câmera antes de salvar.');
 const old=i<0?{}:db.people[i];if(!old)return admin();
 const info={};
 fields.forEach(f=>{let v=$(f[0]).value.trim();if(v.length>f[3])throw Error(f[1]+': texto muito longo.');info[f[0]]=v});
 if(!info.name)return msg('Informe o nome do aluno.');
 const cpf=$('code').value.trim();
 // A base importada pode ser completada aos poucos; não apagar um CPF por engano.
 info.cpf=cpf?readCPF(i):old.cpf||'';
 if(i<0&&!info.cpf)return msg('Informe o CPF do aluno.');
 if(info.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.email))throw Error('Informe um e-mail válido.');
 if([info.phone,info.landline].some(v=>v&&!/^[+()\d\s.-]+$/.test(v)))throw Error('Confira os telefones.');
 if(info.fpjjYear&&!/^\d{4}$/.test(info.fpjjYear))throw Error('Informe um ano F.P.J.J. com quatro dígitos.');
 if(info.registrationNo&&db.people.some((p,j)=>j!==i&&normalized(p.registrationNo||p.sourceId||'')===normalized(info.registrationNo)))throw Error('Este número de cadastro já está em uso.');
 if(info.cep&&!/^\d{5}-?\d{3}$/.test(info.cep))throw Error('Informe um CEP com oito dígitos.');
 info.startDate=studentDate(info.startDate,'Início no jiu-jítsu');
 info.academyStart=studentDate(info.academyStart,'Início na Evolution Team');
 info.birthDate=studentDate(info.birthDate,'Data de nascimento');
 info.bloodType=$('bloodType').value;info.currentDegree=$('currentDegree').value;
 if(info.bloodType&&!bloodTypes.includes(info.bloodType))throw Error('Selecione o tipo sanguíneo.');
 if(info.currentDegree&&!gradeOptions.includes(info.currentDegree))throw Error('Selecione o grau atual.');
 if(info.currentDegree&&!$('belt').value)throw Error('Selecione a faixa atual para informar o grau.');
 info.degrees=readDegrees();info.paymentDay=10;
 info.belt=$('belt').value;info.uf=$('uf').value;
 if(info.belt&&!belts.includes(info.belt))throw Error('Selecione a faixa atual.');
 if(info.uf&&!ufs.includes(info.uf))throw Error('Selecione o estado.');
 info.graduations={};belts.forEach((b,j)=>{const d=studentDate($('grad'+j).value,'Graduação '+b);if(d)info.graduations[b]=d});
 info.photo=validPhoto(photoDraft)?photoDraft:'';
 const updated=Object.assign({},old,info);if(i<0)updated.id=rand(16).join('-');delete updated.pin;
 const people=i<0?db.people.concat(updated):db.people.map((p,j)=>j===i?updated:p);
 await save({people,logs:db.logs});profile(i<0?people.length-1:i);msg('Cadastro salvo.')
})}
function releasePhotoCamera(){
 photoCaptureOpen=false;
 const video=document.getElementById('photoVideo'),panel=document.getElementById('photoCameraPanel');
 if(video){video.srcObject=null;video.pause&&video.pause()}
 if(panel)panel.hidden=true
}
function closePhotoCamera(){stopCam();resetStudentTimer()}
function clearStudentPhoto(){
 if(photoCaptureOpen)closePhotoCamera();
 photoRevision++;photoLoading=false;photoDraft='';$('photoPreview').innerHTML='<span>Sem foto</span>';$('photoFile').value=''
}
function prepareStudentPhoto(source,width,height){
 const side=Math.min(width,height);
 if(!side)throw Error('Imagem vazia. Aguarde a câmera ou escolha outra foto.');
 const c=document.createElement('canvas');
 const render=(size,q)=>{c.width=c.height=size;const ctx=c.getContext('2d');ctx.drawImage(source,(width-side)/2,(height-side)/2,side,side,0,0,size,size);return c.toDataURL('image/jpeg',q)};
 let data=render(320,0.70);
 if(!validPhoto(data))data=render(240,0.55);
 if(!validPhoto(data))throw Error('Foto muito grande após redução. Escolha outra.');
 return data
}
function showStudentPhoto(data){photoDraft=data;$('photoPreview').innerHTML='<img alt="Foto do aluno" src="'+data+'">'}
async function openPhotoCamera(){
 if(mode!=='studentForm'||busy||photoCaptureOpen)return;
 stopCam();const token=epoch;
 photoRevision++;photoLoading=false;photoCaptureOpen=true;
 const video=$('photoVideo'),status=$('photoStatus'),shoot=$('shootPhoto');
 $('photoCameraPanel').hidden=false;shoot.disabled=true;
 status.textContent='Permita o acesso à câmera frontal.';msg('');resetStudentTimer();
 try{
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw Error('Câmera não disponível.');
  const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640}},audio:false});
  if(epoch!==token||mode!=='studentForm'||!photoCaptureOpen){st.getTracks().forEach(t=>t.stop());return}
  stream=st;video.srcObject=st;await video.play();
  if(epoch!==token||mode!=='studentForm'||!photoCaptureOpen)return;
  shoot.disabled=false;status.textContent='Enquadre o rosto e toque em Tirar foto.';
 }catch(e){
  if(epoch!==token)return;
  stopCam();msg('Não foi possível abrir a câmera. Confira a permissão do Safari ou selecione uma foto.');
 }
}
function captureStudentPhoto(){
 if(mode!=='studentForm'||!photoCaptureOpen||!stream)return;
 try{
  const v=$('photoVideo');
  if(v.readyState<2||!v.videoWidth||!v.videoHeight){$('photoStatus').textContent='Aguarde a imagem aparecer antes de tirar a foto.';return}
  const data=prepareStudentPhoto(v,v.videoWidth,v.videoHeight);
  closePhotoCamera();showStudentPhoto(data);msg('Foto capturada. Confira a imagem e salve o cadastro, ou abra a câmera novamente.')
 }catch(e){msg(e.message||'Falha ao capturar a foto.')}
}
function loadStudentPhoto(input){
 const f=input.files[0];if(!f)return;
 if(photoCaptureOpen)closePhotoCamera();
 const token=epoch;
 if(f.size>16000000)return msg('Escolha uma imagem de até 16 MB.');
 if(f.type&&!/^image\//.test(f.type))return msg('Escolha uma imagem.');
 const version=++photoRevision;photoLoading=true;msg('');resetStudentTimer();
 const url=URL.createObjectURL(f),image=new Image();
 const active=()=>mode==='studentForm'&&epoch===token&&version===photoRevision&&document.getElementById(input.id)===input&&input.files[0]===f;
 image.onload=()=>{
  URL.revokeObjectURL(url);if(!active())return;
  try{showStudentPhoto(prepareStudentPhoto(image,image.width,image.height))}
  catch(e){msg(e.message||'Falha ao preparar a imagem.')}finally{photoLoading=false}
 };
 image.onerror=()=>{URL.revokeObjectURL(url);if(active()){photoLoading=false;msg('Não foi possível ler a foto. Utilize JPG ou PNG.')}};
 image.src=url
}
function brDate(v){return v&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v.split('-').reverse().join('/'):'Não informado'}
function studentInfo(p,i){
 const grad=p.graduations||{},events=belts.filter(b=>grad[b]).map(b=>({belt:b,description:'Troca de faixa',date:grad[b]}));
 (p.degrees||[]).forEach(d=>events.push({belt:d.belt,description:d.degree+'º grau',date:d.date}));
 events.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const items=events.map(d=>'<tr><td>'+esc(d.belt)+'</td><td>'+esc(d.description)+'</td><td>'+esc(brDate(d.date))+'</td></tr>').join('');
 const address=[p.street,p.number,p.complement,p.district,p.city,p.uf,p.cep].filter(Boolean).join(' · ');
 const info=[['N.º de cadastro',p.registrationNo||p.sourceId],['N.º F.P.J.J.',[p.fpjjNo,p.fpjjYear].filter(Boolean).join(' / ')],['Nascimento',brDate(p.birthDate)],['RG',p.rg],['Telefone fixo',p.landline],['Celular / WhatsApp',p.phone],['E-mail',p.email],['Endereço',address],['Professor / Instrutor',p.instructor],['Início na Evolution Team',brDate(p.academyStart)],['Início no jiu-jítsu',brDate(p.startDate)],['Mensalidade','Pagamento todo dia 10']];
 const details=info.map(r=>'<dt>'+esc(r[0])+'</dt><dd>'+esc(r[1]||'Não informado')+'</dd>').join('');
 return '<div class="profilehead">'+photoMarkup(p,false)+'<div><small>FICHA DO ALUNO · EVOLUTION TEAM</small><h1>'+esc(p.name)+'</h1><span class="belt-label">'+esc(p.belt?'Faixa '+p.belt+(p.currentDegree?' · '+p.currentDegree+'º grau':''):'Faixa não informada')+'</span></div></div>'+button('Editar cadastro completo','studentForm('+i+')','go')+'<dl class="info">'+details+'</dl><details><summary>Dados de saúde (acesso do professor)</summary><dl class="info"><dt>Tipo sanguíneo</dt><dd>'+esc(p.bloodType||'Não informado')+'</dd><dt>Medicamentos</dt><dd>'+esc(p.medication||'Não informado')+'</dd></dl></details><h2>Histórico de faixas e graus</h2>'+(items?'<table><tr><th>Faixa</th><th>Graduação</th><th>Data</th></tr>'+items+'</table>':'<p>Nenhum registro cadastrado.</p>')
}
