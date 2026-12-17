/* Local, dedicated CPU worker. Never uploads image pixels. */
(function(w){
 'use strict';
 var engine;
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

 function unavailable(){throw new Error('Operação de imagem não disponível no processador facial.');}
 function fail(err,id){w.postMessage({type:'error',id:id,message:String(err&&err.message||err).slice(0,220)});}
 function prepare(){
  if(!w.Promise||!w.Uint8Array||!w.Map||!w.Set||!w.WeakMap)throw new Error('Safari sem recursos básicos (F01). Use o CPF.');
  polyfills();
  // TFJS expects a browser global; media processing is performed on the main page.
  w.window=w;
  w.importScripts('/model/face-api-legacy.min.js?v=3');
  var api=w.faceapi;
  if(!api||!api.tf||!api.nets)throw new Error('Biblioteca facial incompatível (F02). Use o CPF.');
  api.env.setEnv({Canvas:function(){},Image:function(){},ImageData:function(){},Video:function(){},CanvasRenderingContext2D:function(){},createCanvasElement:unavailable,createImageElement:unavailable,fetch:w.fetch.bind(w),readFile:unavailable});
  engine=api.tf;
  engine.env().setPlatform('browser',{fetch:w.fetch.bind(w),now:function(){return Date.now();},encode:function(s){return new w.TextEncoder().encode(s);},decode:function(b){return new w.TextDecoder().decode(b);}});
  return Promise.resolve(engine.setBackend('cpu')).then(function(ok){
   if(ok===false)throw new Error('Processador facial incompatível (F04).');
   return engine.ready?engine.ready():null;
  }).then(function(){
   var n=api.nets;return Promise.all([n.tinyFaceDetector,n.faceLandmark68TinyNet,n.faceRecognitionNet].map(function(net){return net.loadFromUri('/model');}));
  });
 }
 function infer(pixels,width,height){
  var api=w.faceapi,tensor=null,rgb,i,j=0,result,opaque=0;
  try{
   rgb=new Int32Array(width*height*3);
   for(i=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2];if(pixels[i+3]>0)opaque++;}
   if(opaque<width*height*0.75)throw new Error('A foto saiu incompleta ou vazia (F05). Tire outra com o rosto centralizado.');
   tensor=engine.tensor3d(rgb,[height,width,3],'int32');
   result=api.detectAllFaces(tensor,new api.TinyFaceDetectorOptions({inputSize:224,scoreThreshold:0.55})).withFaceLandmarks(true).withFaceDescriptors();
  }catch(err){if(tensor)tensor.dispose();return Promise.reject(err);}
  return Promise.resolve(result).then(function(faces){
   tensor.dispose();
   if(faces.length>1)throw new Error('Aproxime somente um rosto.');
   if(!faces.length)return null;
   var raw=faces[0].descriptor,descriptor=[],norm=0,k;
   if(!raw||raw.length!==128)throw new Error('Biometria incompleta (F06). Use o CPF.');
   for(k=0;k<128;k++){if(typeof raw[k]!=='number'||!isFinite(raw[k]))throw new Error('Processador facial retornou dados inválidos (F07). Use o CPF.');descriptor.push(raw[k]);norm+=raw[k]*raw[k];}
   if(!isFinite(norm)||norm<=0)throw new Error('Biometria sem informação útil (F07). Use o CPF.');
   return descriptor;
  },function(err){tensor.dispose();throw err;});
 }

 w.onmessage=function(e){
  var m=e.data;if(!m||m.type!=='analyze')return;
  infer(new Uint8ClampedArray(m.pixels),m.width,m.height).then(function(vec){
   if(!vec)throw new Error('Nenhum rosto encontrado. Aproxime o rosto, fique de frente e use boa iluminação.');
   w.postMessage({type:'result',id:m.id,descriptor:vec});
  }).catch(function(err){fail(err,m.id);});
 };
 try{prepare().then(function(){w.postMessage({type:'ready'});},function(err){fail(err);});}catch(err){fail(err);}
}(self));
