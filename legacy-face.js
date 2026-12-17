/* ES5 compatibility helpers for the existing face-api bundle, loaded only for a photograph. */
(function(w){
 'use strict';
 var loaded=null;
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
   if(!w.Promise||!w.Uint8Array||!w.Map||!w.Set){reject(new Error('Este navegador não oferece os recursos necessários para reconhecer o rosto. Use o CPF.'));return;}
   polyfills();var script=document.createElement('script');
   script.src='/model/face-api.min.js';
   script.onload=resolve;script.onerror=function(){reject(new Error('Não foi possível carregar o reconhecimento facial.'));};
   document.head.appendChild(script);
  }).then(function(){
   status('Carregando modelos faciais (primeiro uso pode demorar)...');
   var tf=w.faceapi.tf;
   // Prefer GPU where available. Old Safari may only be able to use the CPU.
   return Promise.resolve().then(function(){return tf.setBackend('webgl');}).then(function(ok){if(!ok)return tf.setBackend('cpu');},function(){return tf.setBackend('cpu');});
  }).then(function(){
   var n=w.faceapi.nets;return Promise.all([n.tinyFaceDetector,n.faceLandmark68TinyNet,n.faceRecognitionNet].map(function(net){return net.loadFromUri('/model');}));
  }).then(null,function(err){loaded=null;throw err;});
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
  var api=w.faceapi;
  status('Analisando fotografia. Aguarde...');
  return api.detectAllFaces(canvas,new api.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.55})).withFaceLandmarks(true).withFaceDescriptors().then(function(faces){
   if(faces.length!==1)throw new Error(faces.length?'Aproxime somente um rosto.':'Nenhum rosto encontrado. Tire outra foto ou use o CPF.');
   return Array.from(faces[0].descriptor);
  });
 }
 w.tatameFace={
  recognize:function(file,status){
   if(!w.Promise)return {then:function(ok,fail){fail(new Error('Este Safari não suporta reconhecimento facial.'));}};
   return image(file,640).then(function(canvas){
    return model(status).then(function(){return infer(canvas,status).then(null,function(err){
     // Do not retry a valid inference that found zero or multiple faces.
     if(/rosto/i.test(err.message||'')||w.faceapi.tf.getBackend()==='cpu')throw err;
     status('Tentando processamento compatível com o aparelho...');
     return w.faceapi.tf.setBackend('cpu').then(function(ok){if(!ok)throw err;return infer(canvas,status);});
    });});
   });
  },
  thumbnail:function(file){return image(file,240).then(function(canvas){var quality=.85,s=canvas.toDataURL('image/jpeg',quality);while(s.length>34000&&quality>.2){quality-=.1;s=canvas.toDataURL('image/jpeg',quality);}if(s.length>34000||s.indexOf('data:image/jpeg;base64,')!==0)throw new Error('Não foi possível reduzir a foto.');return s;});}
 };
}(window));
