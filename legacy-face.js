/* ES5 compatibility helpers for the existing face-api bundle, loaded only for a photograph. */
(function(w){
 'use strict';
 var loaded=null,engine=null;
 function fill(value,start,end){var n=this.length,i=start||0,e=end===undefined?n:Math.min(n,end);if(i<0)i=Math.max(0,n+i);if(e<0)e=Math.max(0,n+e);for(;i<e;i++)this[i]=value;return this;}
 function from(source,map,that){var values=[],i,item,iterator;
  if(source==null)throw new TypeError('Invalid input');
  if(typeof Symbol!=='undefined'&&Symbol.iterator&&source[Symbol.iterator]){iterator=source[Symbol.iterator]();while(!(item=iterator.next()).done)values.push(item.value);}
  else for(i=0;i<Number(source.length||0);i++)values.push(source[i]);
  if(map)for(i=0;i<values.length;i++)values[i]=map.call(that,values[i],i);return values;
 }
 function polyfills(){
  if(!Object.assign)Object.assign=function(dest){var i,k,src;for(i=1;i<arguments.length;i++){src=arguments[i];if(src!=null)for(k in src)if(Object.prototype.hasOwnProperty.call(src,k))dest[k]=src[k];}return dest;};
  if(!Array.from)Array.from=from;
  if(!Array.prototype.fill)Array.prototype.fill=fill;
  // TensorFlow 1.7 defines a hook using Symbol.hasInstance at import time.
  // Safari 9 has an incomplete Symbol implementation (the hook arrived in Safari 10).
  if(!w.Symbol)w.Symbol={hasInstance:"__tatame_hasInstance__"};
  else if(!w.Symbol.hasInstance)try{Object.defineProperty(w.Symbol,"hasInstance",{value:w.Symbol("hasInstance")});}catch(e){}
  if(!String.prototype.startsWith)String.prototype.startsWith=function(search,pos){pos=Math.max(0,pos||0);return this.slice(pos,pos+String(search).length)===String(search);};
  if(!String.prototype.endsWith)String.prototype.endsWith=function(search,end){end=end===undefined?this.length:Math.min(this.length,Math.max(0,end));search=String(search);return this.slice(end-search.length,end)===search;};
  if(!String.prototype.repeat)String.prototype.repeat=function(n){return new Array(Math.floor(n)+1).join(String(this));};

  if(!Number.isInteger)Number.isInteger=function(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n;};
  if(!Number.isFinite)Number.isFinite=function(n){return typeof n==='number'&&isFinite(n);};
  if(!Number.isNaN)Number.isNaN=function(n){return n!==n;};
  if(!Math.trunc)Math.trunc=function(n){return n<0?Math.ceil(n):Math.floor(n);};
  if(!Math.sign)Math.sign=function(n){return n===0||n!==n?n:n>0?1:-1;};
  if(!Math.log1p)Math.log1p=function(n){return Math.log(1+n);};
  [w.Float32Array,w.Int32Array,w.Uint8Array,w.Uint16Array,w.Uint32Array,w.Int8Array,w.Int16Array,w.Float64Array,w.Uint8ClampedArray].forEach(function(C){
   if(!C)return;if(!C.from)C.from=function(a,map){return new C(from(a,map));};
   if(!C.prototype.fill)C.prototype.fill=fill;
   if(!C.prototype.slice)C.prototype.slice=function(a,b){return new C(this.subarray(a,b));};
   if(!C.prototype.map)C.prototype.map=function(fn,that){return new C(Array.prototype.map.call(this,fn,that));};
   if(!C.prototype.forEach)C.prototype.forEach=Array.prototype.forEach;
   if(!C.prototype.reduce)C.prototype.reduce=Array.prototype.reduce;
   if(!C.prototype.every)C.prototype.every=Array.prototype.every;
   if(!C.prototype.some)C.prototype.some=Array.prototype.some;

  });
  if(!w.TextEncoder)w.TextEncoder=function(){this.encode=function(s){var a=unescape(encodeURIComponent(s)),out=new Uint8Array(a.length),i;for(i=0;i<a.length;i++)out[i]=a.charCodeAt(i);return out;};};
  if(!w.TextDecoder)w.TextDecoder=function(){this.decode=function(buf){var a=new Uint8Array(buf.buffer||buf,buf.byteOffset||0,buf.byteLength),out='',i;for(i=0;i<a.length;i+=8192)out+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return decodeURIComponent(escape(out));};};
  if(!w.fetch)w.fetch=function(url,options){return new Promise(function(resolve,reject){
   var x=new XMLHttpRequest();x.open('GET',String(url),true);x.responseType='arraybuffer';x.timeout=60000;
   x.onload=function(){var result=x.response;resolve({ok:x.status>=200&&x.status<300,status:x.status,statusText:x.statusText,arrayBuffer:function(){return Promise.resolve(result);},json:function(){return Promise.resolve().then(function(){return JSON.parse(new w.TextDecoder().decode(result));});}});};
   x.onerror=x.ontimeout=function(){reject(new Error('Falha ao carregar modelos faciais.'));};x.send();
  });};
 }
 function model(status){
  if(loaded)return loaded;
  loaded=new Promise(function(resolve,reject){
   if(!w.Promise||!w.Uint8Array||!w.Map||!w.Set||!w.WeakMap){reject(new Error('Safari sem recursos básicos de reconhecimento (F01). Use o CPF.'));return;}
   polyfills();
   if(w.faceapi&&w.faceapi.tf&&w.faceapi.nets){resolve(w.faceapi);return;}
   // An onload event may fire even if evaluation of the library failed.
   // Track that error instead of calling setBackend on an undefined export.
   var script=document.createElement('script'),loadError='',timeout,done=false;
   function onError(e){if(e&&e.filename&&String(e.filename).indexOf('face-api-legacy.min.js')>=0)loadError=String(e.message||'Falha ao executar biblioteca');}
   function finish(err){
    if(done)return;done=true;clearTimeout(timeout);
    if(w.removeEventListener)w.removeEventListener('error',onError);
    if(err){if(script.parentNode)script.parentNode.removeChild(script);reject(err);}
    else resolve(w.faceapi);
   }
   if(w.addEventListener)w.addEventListener('error',onError);
   script.src='/model/face-api-legacy.min.js?v=3';
   script.onload=function(){
    if(!w.faceapi||!w.faceapi.tf||!w.faceapi.nets||typeof w.faceapi.tf.setBackend!=='function'){
     finish(new Error('Biblioteca facial incompatível (F02). '+(loadError?loadError.slice(0,140)+' · ':'')+'Use o CPF.'));
     return;
    }
    finish(null);
   };
   script.onerror=function(){finish(new Error('Falha ao baixar a biblioteca facial (F03). Confira a internet.'));};
   timeout=setTimeout(function(){finish(new Error('Tempo esgotado ao carregar biblioteca (F03).'));},60000);
   document.head.appendChild(script);
  }).then(function(api){
   engine=api.tf;
   if(!engine||typeof engine.setBackend!=='function')throw new Error('Processador facial não disponível (F02). Use o CPF.');
   status('Preparando processamento por CPU...');
   // The first-generation iPad's GPU/WebGL implementation is not reliable.
   // Start directly on CPU and do not attempt a WebGL initialization.
   return Promise.resolve().then(function(){return engine.setBackend('cpu');}).then(function(ok){
    if(ok===false)throw new Error('Processador facial incompatível (F04). Use o CPF.');
    return typeof engine.ready==='function'?engine.ready():null;
   },function(err){throw new Error('Falha ao iniciar processamento por CPU (F04). '+String(err&&err.message||'').slice(0,120));});
  }).then(function(){
   status('Carregando modelos faciais (primeiro uso pode demorar)...');
   var n=w.faceapi.nets;return Promise.all([n.tinyFaceDetector,n.faceLandmark68TinyNet,n.faceRecognitionNet].map(function(net){return net.loadFromUri('/model');}));
  }).then(null,function(err){loaded=null;engine=null;throw err;});
  return loaded;
 }
 function image(file,max){
  return new Promise(function(resolve,reject){
   if(!file||file.size>20*1024*1024){reject(new Error('Selecione uma fotografia de até 20 MB.'));return;}
   var r=new FileReader();
   r.onerror=function(){reject(new Error('Não foi possível abrir a fotografia.'));};
   r.onload=function(){
    var img=new Image();
    img.onerror=function(){reject(new Error('Formato de fotografia não suportado.'));};
    img.onload=function(){try{
     var scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas);
    }catch(e){reject(e);}};
    img.src=r.result;
   };r.readAsDataURL(file);
  });
 }
 function infer(canvas,status){
  var api=w.faceapi,tensor=null,pixels,rgb,i,j=0,result;
  status('Analisando fotografia por CPU. Aguarde...');
  try{
   // Feed plain RGB data to the CPU backend, avoiding WebGL/fromPixels paths.
   pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
   rgb=new Int32Array(canvas.width*canvas.height*3);
   for(i=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2];}
   tensor=engine.tensor3d(rgb,[canvas.height,canvas.width,3],'int32');
   result=api.detectAllFaces(tensor,new api.TinyFaceDetectorOptions({inputSize:224,scoreThreshold:0.55})).withFaceLandmarks(true).withFaceDescriptors();
  }catch(err){if(tensor)tensor.dispose();return Promise.reject(err);}
  return Promise.resolve(result).then(function(faces){
   tensor.dispose();
   if(faces.length!==1)throw new Error(faces.length?'Aproxime somente um rosto.':'Nenhum rosto encontrado. Tire outra foto ou use o CPF.');
   return Array.from(faces[0].descriptor);
  },function(err){tensor.dispose();throw err;});
 }
 w.tatameFace={
  recognize:function(file,status){
   if(!w.Promise)return {then:function(ok,fail){fail(new Error('Este Safari não suporta reconhecimento facial.'));}};
   return image(file,480).then(function(canvas){
    return model(status).then(function(){return infer(canvas,status);});
   });
  },
  thumbnail:function(file){return image(file,240).then(function(canvas){var quality=.85,s=canvas.toDataURL('image/jpeg',quality);while(s.length>34000&&quality>.2){quality-=.1;s=canvas.toDataURL('image/jpeg',quality);}if(s.length>34000||s.indexOf('data:image/jpeg;base64,')!==0)throw new Error('Não foi possível reduzir a foto.');return s;});}
 };
}(window));
