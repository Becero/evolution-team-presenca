/* ES5 only: Safari in iOS 9 does not support the modern application syntax. */
(function(){
 'use strict';
 var entry='',busy=false,successTimer=null,entryTimer=null,faceGeneration=0,screen='',nodes={};
 function el(id){return nodes[id]||(nodes[id]=document.getElementById(id));}
 function show(id){
  var names=['loading','auth','terminal','adminAuth','adminPanel'],i,main=document.getElementsByTagName('main')[0];
  if(screen!==id){clearTimeout(entryTimer);if(screen==='terminal'||screen==='adminPanel')window.tatameFace.stop();screen=id;}
  for(i=0;i<names.length;i++)el(names[i]).className=names[i]===id?'':'hide';
  main.className=id==='adminPanel'?'wide':id==='terminal'?'terminal-mode':'';
  if(id==='terminal')window.tatameFace.observe(function(s){if(el('faceWarmStatus').textContent!==s)el('faceWarmStatus').textContent=s;});
 }
 function notice(message,good){
  var n=el('notice'),style=message?(good?'good':''):'hide',value=message||'';
  clearTimeout(successTimer);
  if(n.className!==style)n.className=style;
  if(n.textContent!==value)n.textContent=value;
 }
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
  clearTimeout(entryTimer);lock(true);notice('Registrando presença...');
  request('mark','POST',payload,function(err,r,status){
   lock(false);
   if(err){if(status===401){reset();show('auth');}else if(status===404||status===400)reset();else restartEntryTimer();notice(err);return;}
   reset();notice((r.duplicate?'Presença já registrada':'Presença confirmada!')+' · '+r.firstName+' · '+r.session,true);
   successTimer=setTimeout(function(){notice('');},5000);
  });
 }
 function mark(){if(entry.length!==11){notice('Digite os 11 números do CPF.');return;}sendMark({cpf:entry});}
 el('facePhoto').onclick=function(){if(!busy)window.tatameFace.prepare();};
 el('facePhoto').onchange=function(){
  var file=this.files&&this.files[0];this.value='';if(!file||busy)return;
  reset();lock(true);notice('Preparando reconhecimento facial...');
  var ticket=++faceGeneration;el('cancelFace').className='';
  function finished(){el('cancelFace').className='hide';}
  function failed(err){if(ticket!==faceGeneration)return;finished();faceGeneration++;lock(false);notice((err&&err.message)||'Reconhecimento indisponível. Use o CPF.');}
  
  try{window.tatameFace.recognize(file,function(s){if(ticket===faceGeneration)notice(s);},null,function(){return ticket===faceGeneration;}).then(function(vec){if(ticket!==faceGeneration)return;finished();sendMark({descriptor:vec});},function(err){failed(err);});}catch(e){failed(e);}
 };
 el('cancelFace').onclick=function(){faceGeneration++;window.tatameFace.cancel();this.className='hide';lock(false);notice('Análise cancelada. Use o CPF ou tente outra foto.');};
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
  if(key==='ok'){mark();return;}
  if(!entry)window.tatameFace.stop();
  if(el('notice').className!=='hide')notice('');
  if(key==='del')entry=entry.slice(0,-1);else if(entry.length<11)entry+=key;dots();restartEntryTimer();
 };
 el('clear').onclick=function(){if(!busy){reset();notice('');}};
 el('exit').onclick=function(){
  if(busy||!window.confirm('Encerrar o terminal de presença?'))return;
  lock(true);request('logout','POST',{},function(err){lock(false);if(err){notice(err);return;}reset();notice('');show('auth');});
 };
 window.tatameFastTouch.install(document);
 dots();start();
}());
