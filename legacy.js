/* ES5 only: Safari in iOS 9 does not support the modern application syntax. */
(function(){
 'use strict';
 var entry='',busy=false,successTimer=null,faceGeneration=0,faceTimer=null,faceTask=false;
 function el(id){return document.getElementById(id);}
 function show(id){var names=['loading','auth','terminal','adminAuth','adminPanel'],i;for(i=0;i<names.length;i++)el(names[i]).className=names[i]===id?'':'hide';document.getElementsByTagName('main')[0].className=id==='adminPanel'?'wide':'';}
 function notice(message,good){clearTimeout(successTimer);el('notice').className=message?(good?'good':''):'hide';el('notice').textContent=message||'';}
 function dots(){var s='',i;for(i=0;i<11;i++)s+=i<entry.length?'●':'○';el('dots').textContent=s;}
 function reset(){entry='';dots();}
 function lock(value){
  var buttons=el('pad').getElementsByTagName('button'),i;busy=value;
  for(i=0;i<buttons.length;i++)buttons[i].disabled=value;
  el('facePhoto').disabled=value;el('faceLabel').className=value?'capture disabled':'capture';el('adminFromTerminal').disabled=value;el('adminFromLogin').disabled=value;el('clear').disabled=value;el('exit').disabled=value;el('loginBtn').disabled=value;el('retry').disabled=value;
 }
 function request(path,method,data,done){
  var xhr=new XMLHttpRequest(),ended=false;
  function complete(err,result,status){if(ended)return;ended=true;done(err,result,status);}
  try{
   xhr.open(method,'/api/legacy/'+path,true);xhr.timeout=15000;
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
 function sendMark(payload){
  lock(true);notice('Registrando presença...');
  request('mark','POST',payload,function(err,r,status){
   lock(false);
   if(err){if(status===401){reset();show('auth');}else if(status===404||status===400)reset();notice(err);return;}
   reset();notice((r.duplicate?'Presença já registrada':'Presença confirmada!')+' · '+r.firstName+' · '+r.session,true);
   successTimer=setTimeout(function(){notice('');},5000);
  });
 }
 function mark(){if(entry.length!==11){notice('Digite os 11 números do CPF.');return;}sendMark({cpf:entry});}
 el('facePhoto').onchange=function(){
  var file=this.files&&this.files[0];this.value='';if(!file||busy)return;if(faceTask){notice('A análise anterior ainda está terminando. Use o CPF.');return;}
  faceTask=true;reset();lock(true);notice('Preparando reconhecimento facial...');
  var ticket=++faceGeneration;el('cancelFace').className='';
  function finished(){clearTimeout(faceTimer);el('cancelFace').className='hide';}
  function failed(err){if(ticket!==faceGeneration)return;finished();faceGeneration++;lock(false);notice((err&&err.message)||'Reconhecimento indisponível. Use o CPF.');}
  faceTimer=setTimeout(function(){failed(new Error('O reconhecimento demorou demais. Utilize o CPF.'));},240000);
  try{window.tatameFace.recognize(file,function(s){if(ticket===faceGeneration)notice(s);},null,function(){return ticket===faceGeneration;}).then(function(vec){faceTask=false;if(ticket!==faceGeneration)return;finished();sendMark({descriptor:vec});},function(err){faceTask=false;failed(err);});}catch(e){faceTask=false;failed(e);}
 };
 el('cancelFace').onclick=function(){faceGeneration++;clearTimeout(faceTimer);this.className='hide';lock(false);notice('Análise cancelada. Use o CPF ou tente outra foto.');};
 window.tatameLegacy={show:show,notice:notice,request:request,start:start,reset:reset,isBusy:function(){return busy;}};
 el('retry').onclick=start;
 el('loginForm').onsubmit=function(e){
  if(e)e.preventDefault();if(busy)return false;
  var user=el('user').value,password=el('password').value;el('password').value='';
  if(!user||!password){notice('Informe usuário e senha.');return false;}
  lock(true);notice('Ativando terminal...');
  request('login','POST',{username:user,password:password},function(err){
   lock(false);if(err){notice(err);return;}el('user').value='';reset();notice('');show('terminal');
  });return false;
 };
 el('pad').onclick=function(e){
  if(busy)return;var key=(e.target||e.srcElement).getAttribute('data-key');if(!key)return;
  notice('');if(key==='ok'){mark();return;}if(key==='del')entry=entry.slice(0,-1);else if(entry.length<11)entry+=key;dots();
 };
 el('clear').onclick=function(){if(!busy){reset();notice('');}};
 el('exit').onclick=function(){
  if(busy||!window.confirm('Encerrar o terminal de presença?'))return;
  lock(true);request('logout','POST',{},function(err){lock(false);if(err){notice(err);return;}reset();notice('');show('auth');});
 };
 dots();start();
}());
