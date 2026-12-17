(function(){
 'use strict';
 const el=id=>document.getElementById(id),stateKey='tatame-terminal-camera-v1';
 let entry='',busy=false,entryTimer=null,noticeTimer=null,stream=null,epoch=0,modelPromise=null,lastVector=null,cameraActive=false;
 function clearReceipt(){
  if(el('receipt').hidden)return;
  el('receipt').hidden=true;el('receiptPhoto').hidden=true;el('receiptPhoto').removeAttribute('src');
  for(const id of ['receiptTitle','receiptName','receiptSession'])el(id).textContent='';
 }
 const status=(s,good=false)=>{clearTimeout(noticeTimer);clearReceipt();const n=el('status');el('statusMessage').textContent=s||'';n.className='status'+(good?' good':'');n.hidden=!s;};
 function showReceipt(r){
  status('');if(document.hidden)return;el('status').className='status good';el('status').hidden=false;
  el('receiptTitle').textContent=r.duplicate?'Presença já registrada':'Presença confirmada!';
  el('receiptName').textContent=r.firstName||'Aluno';el('receiptSession').textContent=r.session||'';
  const photo=r.photo,valid=typeof photo==='string'&&photo.length<=34000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo);
  el('receiptFallback').hidden=valid;
  if(valid){el('receiptPhoto').src=photo;el('receiptPhoto').hidden=false;}
  el('receipt').hidden=false;noticeTimer=setTimeout(()=>status(''),5000);
 }
 el('receiptPhoto').onerror=()=>{el('receiptPhoto').hidden=true;el('receiptPhoto').removeAttribute('src');el('receiptFallback').hidden=false;};
 function show(id){for(const name of ['loading','auth','kiosk'])el(name).hidden=name!==id;}
 function draw(){el('cpfDisplay').textContent=entry?entry.replace(/^(\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3})(?=\d)/,'$1.').replace(/^(\d{3}\.\d{3}\.\d{3})(?=\d)/,'$1-'):'Digite o CPF';el('cpfDisplay').className=entry?'':'empty';}
 function reset(){clearTimeout(entryTimer);entry='';draw();}
 function lock(value){busy=value;for(const button of el('pad').querySelectorAll('button'))button.disabled=value;el('clear').disabled=value;el('exit').disabled=value;el('activateButton').disabled=value;}
 async function api(path,payload){
  const controller=typeof AbortController!=='undefined'?new AbortController():null;
  let timeout;
  try{
   const response=await Promise.race([fetch(path,{method:payload===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Tatame-Legacy':'1'},...(payload===undefined?{}:{body:JSON.stringify(payload)}),...(controller?{signal:controller.signal}:{})}),new Promise((_,reject)=>{timeout=setTimeout(()=>{if(controller)controller.abort();reject(Error('Sem conexão. Tente novamente.'));},15000)})]);
   const r=await response.json();if(!response.ok){const e=Error(r.error||'Serviço indisponível.');e.status=response.status;throw e;}return r;
  }finally{clearTimeout(timeout);}
 }
 function cameraPreference(value){try{if(value!==undefined)sessionStorage.setItem(stateKey,value?'1':'0');return sessionStorage.getItem(stateKey)==='1';}catch{return false;}}
 function stopCamera(forget=true){epoch++;cameraActive=false;lastVector=null;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}el('video').srcObject=null;el('cameraArea').hidden=true;el('cameraButton').hidden=false;el('cameraButton').disabled=false;if(forget)cameraPreference(false);}
 async function start(){
  show('loading');el('retry').hidden=true;status('');
  try{const r=await api('/api/legacy/me');show(r.authenticated?'kiosk':'auth');if(r.authenticated&&cameraPreference())startCamera();}
  catch(e){status(e.message);el('retry').hidden=false;}
 }
 el('retry').onclick=start;
 el('activate').onsubmit=async event=>{
  event.preventDefault();if(busy)return;const password=el('password').value;el('password').value='';if(!password)return;lock(true);status('Ativando terminal…');
  try{await api('/api/terminal/activate',{password,device:'modern'});reset();status('');show('kiosk');}catch(e){status(e.message);}finally{lock(false);}
 };
 async function mark(payload){
  if(busy)return;lock(true);clearTimeout(entryTimer);status('Registrando presença…');
  try{const r=await api('/api/legacy/mark',{...payload,includePhoto:true});reset();showReceipt(r);}
  catch(e){reset();status(e.message);if(e.status===401){stopCamera();show('auth');}}
  finally{lock(false);}
 }
 el('pad').onclick=e=>{if(busy)return;const key=e.target.getAttribute('data-key');if(!key)return;if(key==='ok'){if(entry.length===11)mark({cpf:entry});else status('Digite os 11 números do CPF.');return;}status('');if(key==='del')entry=entry.slice(0,-1);else if(entry.length<11)entry+=key;draw();clearTimeout(entryTimer);if(entry)entryTimer=setTimeout(reset,30000);};
 el('clear').onclick=()=>{reset();status('');};
 el('exit').onclick=async()=>{if(busy||!confirm('Encerrar o terminal de presença?'))return;lock(true);stopCamera();try{await api('/api/legacy/logout',{});reset();status('');show('auth');}catch(e){status(e.message);}finally{lock(false);}};
 function models(){
  if(!modelPromise)modelPromise=new Promise((resolve,reject)=>{if(window.faceapi)return resolve();const s=document.createElement('script');s.src='/model/face-api.min.js';s.onload=resolve;s.onerror=()=>reject(Error('Não foi possível carregar o reconhecimento.'));document.head.append(s);}).then(()=>Promise.all([faceapi.nets.tinyFaceDetector,faceapi.nets.faceLandmark68TinyNet,faceapi.nets.faceRecognitionNet].map(n=>n.loadFromUri('/model')))).catch(e=>{modelPromise=null;throw e;});
  return modelPromise;
 }
 async function startCamera(){
  if(cameraActive)return;cameraActive=true;const ticket=++epoch;el('cameraButton').hidden=true;el('cameraArea').hidden=false;el('cameraStatus').textContent='Abrindo câmera e carregando modelos…';
  try{
   if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw Error('Câmera indisponível neste navegador. Use o CPF.');
   // Start the camera on the user's gesture and load the models independently.
   const live=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480},height:{ideal:360}},audio:false});
   if(ticket!==epoch){live.getTracks().forEach(t=>t.stop());return;}stream=live;el('video').srcObject=stream;await models();if(ticket!==epoch)return;cameraPreference(true);el('cameraStatus').textContent='Aproxime seu rosto da câmera.';scan(ticket);
  }catch(e){if(ticket===epoch){stopCamera();status(e.message||'Câmera indisponível. Use o CPF.');}}
 }
 function closeEnough(a,b){return a&&b&&Math.sqrt(a.reduce((sum,n,i)=>sum+(n-b[i])**2,0))<.4;}
 async function scan(ticket){
  if(ticket!==epoch||!cameraActive)return;
  try{
   if(!busy&&!entry&&el('video').readyState>=2){
    const faces=await faceapi.detectAllFaces(el('video'),new faceapi.TinyFaceDetectorOptions({inputSize:224,scoreThreshold:.55})).withFaceLandmarks(true).withFaceDescriptors();
    if(ticket!==epoch||!cameraActive)return;
    if(!faces.length){lastVector=null;el('cameraStatus').textContent='Aproxime seu rosto da câmera.';}
    else if(faces.length>1){el('cameraStatus').textContent='Aproxime apenas um rosto.';}
    else if(!busy&&!entry){const vec=Array.from(faces[0].descriptor);if(vec.length===128&&vec.every(Number.isFinite)&&!closeEnough(lastVector,vec)){lastVector=vec;el('cameraStatus').textContent='Identificando…';await mark({descriptor:vec});if(ticket!==epoch)return;el('cameraStatus').textContent='Pronto para o próximo aluno.';}}
   }
  }catch(e){if(ticket===epoch){stopCamera();status('Reconhecimento indisponível. Use o CPF.');}return;}
  if(ticket===epoch)setTimeout(()=>scan(ticket),400);
 }
 el('cameraButton').onclick=startCamera;el('closeCamera').onclick=()=>stopCamera();
 window.addEventListener('pagehide',()=>{status('');stopCamera(false);});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&!el('receipt').hidden)status('');});
 start();
}());
