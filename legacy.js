/* ES5 only: Safari in iOS 9 does not support the modern application syntax. */
(function(){
 'use strict';
 var entry='',busy=false,successTimer=null,entryTimer=null,screen='',nodes={};
 function el(id){return nodes[id]||(nodes[id]=document.getElementById(id));}
 function show(id){
  var names=['loading','auth','terminal','adminAuth','adminPanel'],i,main=document.getElementsByTagName('main')[0];
  if(screen!==id){clearTimeout(entryTimer);if(screen==='adminPanel')window.tatameFace.stop();screen=id;}
  for(i=0;i<names.length;i++)el(names[i]).className=names[i]===id?'':'hide';
  if(id!=='adminPanel')el('legacyLogo').disabled=true;
  main.className=id==='adminPanel'?'wide':id==='terminal'?'terminal-mode':'';
 }
 function clearReceipt(){
  if(el('receipt').hidden)return;
  el('receipt').hidden=true;el('receiptPhoto').hidden=true;el('receiptPhoto').removeAttribute('src');
  el('receiptTitle').textContent='';el('receiptName').textContent='';el('receiptSession').textContent='';
 }
 function notice(message,good){
  var n=el('notice'),style=message?(good?'good':''):'hide',value=message||'';
  clearTimeout(successTimer);clearReceipt();
  if(n.className!==style)n.className=style;
  if(el('noticeMessage').textContent!==value)el('noticeMessage').textContent=value;
 }
 function showReceipt(r){
  notice('');if(document.hidden)return;el('notice').className='good';
  el('receiptTitle').textContent=r.duplicate?'Presença já registrada':'Presença confirmada!';
  el('receiptName').textContent=r.firstName||'Aluno';
  el('receiptSession').textContent=r.session||'';
  var photo=r.photo,valid=typeof photo==='string'&&photo.length<=34000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo);
  el('receiptFallback').hidden=valid;
  if(valid){el('receiptPhoto').src=photo;el('receiptPhoto').hidden=false;}
  el('receipt').hidden=false;
  successTimer=setTimeout(function(){notice('');},5000);
 }
 el('receiptPhoto').onerror=function(){el('receiptPhoto').hidden=true;el('receiptPhoto').removeAttribute('src');el('receiptFallback').hidden=false;};
 function dots(){
  var value=entry.replace(/^(\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3}\.\d{3})(?=\d)/,'$1-')||'Digite o CPF';
  if(el('dots').textContent!==value)el('dots').textContent=value;
  var cls=entry?'':'empty';if(el('dots').className!==cls)el('dots').className=cls;
 }
 function reset(){clearTimeout(entryTimer);entry='';dots();}
 function restartEntryTimer(){clearTimeout(entryTimer);if(entry)entryTimer=setTimeout(function(){if(!busy)reset();},30000);}
 function lock(value){
  if(busy===value)return;var buttons=el('pad').getElementsByTagName('button'),i;busy=value;
  for(i=0;i<buttons.length;i++)buttons[i].disabled=value;
  el('adminFromTerminal').disabled=value;el('adminFromLogin').disabled=value;el('clear').disabled=value;el('exit').disabled=value;el('loginBtn').disabled=value;el('retry').disabled=value;
 }
 function request(path,method,data,done){
  var xhr=new XMLHttpRequest(),ended=false;
  function complete(err,result,status){if(ended)return;ended=true;done(err,result,status);}
  try{
   xhr.open(method,path==='activate'?'/api/terminal/activate':'/api/legacy/'+path,true);xhr.timeout=15000;
   xhr.setRequestHeader('X-Tatame-Legacy','1');
   if(method==='POST')xhr.setRequestHeader('Content-Type','application/json');
   xhr.onreadystatechange=function(){
    var result;
    if(xhr.readyState!==4)return;
    if(!xhr.status){complete('Sem conexão. A presença não foi confirmada. Tente novamente.',null,0);return;}
    try{result=JSON.parse(xhr.responseText);}catch(e){complete('Resposta indisponível. Tente novamente.',null,xhr.status);return;}
    if(xhr.status>=200&&xhr.status<300)complete(null,result,xhr.status);
    else complete(result.error||'Serviço indisponível. Tente novamente.',null,xhr.status);
   };
   xhr.onerror=xhr.ontimeout=function(){complete('Sem conexão. Tente novamente.',null,0);};
   xhr.send(method==='POST'?JSON.stringify(data||{}):null);
  }catch(e){complete('Não foi possível conectar ao serviço.',null,0);}
 }
 function start(){
  show('loading');el('retry').className='hide';notice('');lock(true);
  request('me','GET',null,function(err,r){
   lock(false);if(err){notice(err);el('retry').className='';return;}
   show(r.authenticated?'terminal':'auth');reset();
  });
 }
 function sendMark(cpf){
  clearTimeout(entryTimer);lock(true);notice('Registrando presença...');
  request('mark','POST',{cpf:cpf,includePhoto:true},function(err,r,status){
   lock(false);
   if(err){if(status===401){reset();show('auth');}else if(status===404||status===400)reset();else restartEntryTimer();notice(err);return;}
   reset();showReceipt(r);
  });
 }
 function mark(){if(entry.length!==11){notice('Digite os 11 números do CPF.');return;}sendMark(entry);}
 window.tatameLegacy={show:show,notice:notice,request:request,start:start,reset:reset,isBusy:function(){return busy;}};
 el('retry').onclick=start;
 el('loginForm').onsubmit=function(e){
  if(e)e.preventDefault();if(busy)return false;
  var password=el('password').value;el('password').value='';
  if(!password){notice('Informe a senha do terminal.');return false;}
  lock(true);notice('Ativando terminal...');
  request('activate','POST',{password:password,device:'legacy'},function(err){
   lock(false);if(err){notice(err);return;}reset();notice('');show('terminal');
  });return false;
 };
 el('pad').onclick=function(e){
  if(busy)return;var key=(e.target||e.srcElement).getAttribute('data-key');if(!key)return;
  if(key==='ok'){mark();return;}
  if(el('notice').className!=='hide')notice('');
  if(key==='del')entry=entry.slice(0,-1);else if(entry.length<11)entry+=key;dots();restartEntryTimer();
 };
 el('clear').onclick=function(){if(!busy){reset();notice('');}};
 el('exit').onclick=function(){
  if(busy||!window.confirm('Encerrar o terminal de presença?'))return;
  lock(true);request('logout','POST',{},function(err){lock(false);if(err){notice(err);return;}reset();notice('');show('auth');});
 };
 document.addEventListener('visibilitychange',function(){if(document.hidden&&!el('receipt').hidden)notice('');});
 window.tatameFastTouch.install(document);
 dots();start();
}());
