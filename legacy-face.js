/* ES5 compatibility helpers for the existing face-api bundle, loaded only for a photograph. */
(function(w){
 'use strict';
 // Read only the JPEG header. Decode with orientation reset to 1, then
 // rotate the pixels ourselves so old/new Safari cannot disagree on EXIF.
 function jpegOrientation(buffer){
  var v=new DataView(buffer),n=v.byteLength,p=2,marker,len,tiff,little,ifd,count,i,entry,o;
  if(n<4||v.getUint16(0)!==0xffd8)return null;
  while(p+4<=n){
   if(v.getUint8(p++)!==255)break;
   while(p<n&&v.getUint8(p)===255)p++;
   if(p>=n)break;marker=v.getUint8(p++);if(marker===0xda||marker===0xd9)break;
   if(marker===0||marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
   if(p+2>n)break;len=v.getUint16(p);if(len<2||p+len>n)break;
   if(marker===0xe1&&len>=16&&v.getUint32(p+2)===0x45786966&&v.getUint16(p+6)===0){
    tiff=p+8;little=v.getUint16(tiff)===0x4949;
    if(!little&&v.getUint16(tiff)!==0x4d4d||v.getUint16(tiff+2,little)!==42)break;
    ifd=tiff+v.getUint32(tiff+4,little);if(ifd<tiff||ifd+2>p+len)break;
    count=v.getUint16(ifd,little);
    for(i=0;i<count;i++){
     entry=ifd+2+i*12;if(entry+12>p+len)break;
     if(v.getUint16(entry,little)===0x0112&&v.getUint16(entry+2,little)===3&&v.getUint32(entry+4,little)===1){
      o=v.getUint16(entry+8,little);if(o>=1&&o<=8)return {value:o,offset:entry+8,little:little};
     }
    }
   }
   p+=len;
  }
  return null;
 }
 function orient(canvas,orientation){
  if(!orientation||orientation===1)return canvas;
  var out=document.createElement('canvas'),width=canvas.width,height=canvas.height,ctx;
  out.width=orientation>=5?height:width;out.height=orientation>=5?width:height;ctx=out.getContext('2d');
  var transforms={2:[-1,0,0,1,width,0],3:[-1,0,0,-1,width,height],4:[1,0,0,-1,0,height],5:[0,1,1,0,0,0],6:[0,1,-1,0,height,0],7:[0,-1,-1,0,height,width],8:[0,-1,1,0,0,width]};
  ctx.transform.apply(ctx,transforms[orientation]);ctx.drawImage(canvas,0,0);return out;
 }
 function squashRatio(img,width,height){
  // Classic iOS JPEG canvas bug: the bottom of a scaled image can be transparent.
  if(!/OS (?:[6-9]|10)_/.test(String(w.navigator&&w.navigator.userAgent||''))||height>4096)return 1;
  try{
   var probe=document.createElement('canvas');probe.width=1;probe.height=height;
   var ctx=probe.getContext('2d');ctx.drawImage(img,0,0);
   var pixels=ctx.getImageData(0,0,1,height).data,low=0,high=height,mid;
   if(pixels[3]===0||pixels[(height-1)*4+3]!==0)return 1;
   while(high-low>1){mid=(low+high)>>1;if(pixels[mid*4+3]===0)high=mid;else low=mid;}
   var ratio=high/height;return ratio>=0.25&&ratio<0.99?ratio:1;
  }catch(e){return 1;}
 }
 function image(file,max){
  return new Promise(function(resolve,reject){
   if(!file||file.size>20*1024*1024){reject(new Error('Selecione uma fotografia de até 20 MB.'));return;}
   var URLApi=w.URL||w.webkitURL,slicer=file.slice||file.webkitSlice;
   function open(src,orientation,revoke,fallback){
    var img=new Image();
    img.onerror=function(){if(revoke)revoke();if(fallback){fallback();return;}reject(new Error('Formato de fotografia não suportado.'));};
    img.onload=function(){try{
     var width=img.naturalWidth||img.width,height=img.naturalHeight||img.height;
     if(!width||!height)throw new Error('A câmera retornou uma foto vazia. Tire outra.');
     var scale=Math.min(1,max/Math.max(width,height)),canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
     var ratio=squashRatio(img,width,height);
     canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height/ratio);
     if(revoke)revoke();resolve(orient(canvas,orientation));
    }catch(e){if(revoke)revoke();reject(e);}};
    img.src=src;
   }
   function dataUrl(){
    var r=new FileReader();r.onerror=function(){reject(new Error('Não foi possível abrir a fotografia.'));};
    r.onload=function(){open(r.result,1,null,null);};r.readAsDataURL(file);
   }
   if(!URLApi||!URLApi.createObjectURL||!slicer||!w.Blob){dataUrl();return;}
   function objectUrl(blob,o){
    try{var url=URLApi.createObjectURL(blob);open(url,o,function(){URLApi.revokeObjectURL(url);},dataUrl);}catch(e){dataUrl();}
   }
   try{
    var header=new FileReader();
    if(typeof header.readAsArrayBuffer!=='function'){dataUrl();return;}
    header.onerror=dataUrl;
    header.onload=function(){
     try{
      var meta=jpegOrientation(header.result);
      if(!meta||meta.value===1){objectUrl(file,1);return;}
      var replacement=new Uint8Array(meta.little?[1,0]:[0,1]);
      var reset=new Blob([slicer.call(file,0,meta.offset),replacement,slicer.call(file,meta.offset+2)],{type:'image/jpeg'});
      objectUrl(reset,meta.value);
     }catch(e){dataUrl();}
    };
    header.readAsArrayBuffer(slicer.call(file,0,Math.min(file.size,256*1024)));
   }catch(e){dataUrl();}
  });
 }

 var worker=null,state='idle',job=null,activeId=null,nextId=0,lastError='',warmStatus=null,watchdog=null,statusMessage='Facial: preparação ao abrir a câmera.';
 function update(value){statusMessage=value;if(warmStatus)warmStatus(value);}
 function observe(status){warmStatus=status;if(status)status(statusMessage);}
 function prepare(status){
  if(status)warmStatus=status;
  if(state==='working'){update('Processador facial ocupado.');return;}
  if(state==='ready'){update('Reconhecimento facial pronto.');return;}
  if(state==='loading'){update('Preparando reconhecimento facial...');return;}
  if(!w.Worker){state='error';lastError='Este Safari não suporta processamento facial rápido. Use o CPF.';update(lastError);return;}
  state='loading';update('Preparando reconhecimento facial...');
  try{
   var instance=new w.Worker('/legacy-face-worker.js?v=1');worker=instance;
   worker.onmessage=function(e){
    if(worker!==instance)return;
    var m=e.data;
    if(m.type==='ready'){clearTimeout(watchdog);state='ready';update('Reconhecimento facial pronto.');if(job)dispatch();return;}
    if(m.type==='error'&&m.id==null){broken(m.message);return;}
    if(m.id!==activeId)return;
    clearTimeout(watchdog);activeId=null;state='ready';update('Reconhecimento facial pronto.');
    if(job&&job.id===m.id){if(m.type==='result')job.finish(null,m.descriptor);else job.finish(new Error(m.message));}
   };
   watchdog=setTimeout(function(){broken('Não foi possível preparar os modelos faciais. Use o CPF.');},60000);
   worker.onerror=function(e){if(worker!==instance)return;broken('Processador facial indisponível (F02). Use o CPF.');};
  }catch(e){broken('Não foi possível iniciar o reconhecimento. Use o CPF.');}
 }
 function broken(message){
  clearTimeout(watchdog);if(worker)worker.terminate();worker=null;state='error';activeId=null;lastError=message;update(message);
  if(job)job.finish(new Error(message));
 }
 function stop(){
  if(!worker&&state==='idle'&&!job)return;
  clearTimeout(watchdog);var previous=worker;worker=null;state='idle';activeId=null;lastError='';
  if(previous)previous.terminate();
  if(job)job.finish(new Error('Análise cancelada.'));
  update('Facial: preparação ao abrir a câmera.');
 }
 function dispatch(){
  if(!job||!job.canvas||state!=='ready')return;
  if(!job.valid()){job.finish(new Error('Análise cancelada.'));return;}
  try{
   var c=job.canvas,p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   var msg={type:'analyze',id:job.id,width:c.width,height:c.height,pixels:p.buffer};
   state='working';update('Processador facial ocupado.');activeId=job.id;job.canvas=null;job.status('Reconhecendo rosto...');
   watchdog=setTimeout(function(){broken('Processador facial muito lento. Use o CPF.');},20000);
   try{worker.postMessage(msg,[p.buffer]);}catch(e){worker.postMessage(msg);}
  }catch(e){clearTimeout(watchdog);activeId=null;state='ready';if(job)job.finish(e);}
 }
 function recognize(file,status,preview,shouldContinue){
  return new Promise(function(resolve,reject){
   if(job||state==='working'){reject(new Error('Processador facial ocupado. Use o CPF ou tente novamente.'));return;}
   prepare();
   if(state==='error'){reject(new Error(lastError));return;}
   var id=++nextId,started=Date.now(),timer;
   function valid(){return (!shouldContinue||shouldContinue())&&Date.now()-started<5000;}
   function finish(err,result){
    if(!job||job.id!==id)return;
    clearTimeout(timer);job=null;
    if(err)reject(err);else if(!valid())reject(new Error('Análise cancelada ou tempo esgotado. Use o CPF.'));else resolve(result);
   }
   job={id:id,canvas:null,valid:valid,finish:finish,status:status};
   timer=setTimeout(function(){var analyzing=state==='working';finish(new Error('Limite de 5 segundos atingido. Use o CPF.'));if(analyzing)stop();},5000);
   status(state==='loading'?'Preparando reconhecimento facial...':'Preparando foto...');
   image(file,320).then(function(canvas){
    if(!job||job.id!==id)return;
    if(!valid()){finish(new Error('Análise cancelada ou tempo esgotado. Use o CPF.'));return;}
    if(preview)try{preview(canvas.toDataURL('image/jpeg',.72));}catch(e){}
    job.canvas=canvas;dispatch();
   },finish);
  });
 }
 w.tatameFace={
  prepare:prepare,observe:observe,recognize:recognize,stop:stop,
  cancel:stop,
  thumbnail:function(file){return image(file,240).then(function(canvas){var quality=.85,s=canvas.toDataURL('image/jpeg',quality);while(s.length>34000&&quality>.2){quality-=.1;s=canvas.toDataURL('image/jpeg',quality);}if(s.length>34000||s.indexOf('data:image/jpeg;base64,')!==0)throw new Error('Não foi possível reduzir a foto.');return s;});}
 };
}(window));
