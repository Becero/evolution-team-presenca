const vm=require('vm'),fs=require('fs'),assert=require('assert/strict'),path=require('path');
const root=process.cwd();
require('node:child_process').execFileSync(process.execPath,['cloudflare/build.mjs'],{stdio:'ignore'});
async function testMain(){
 const c={console,setTimeout,clearTimeout,navigator:{userAgent:'iPad; CPU OS 9_3_5'}};
 c.window=c;vm.createContext(c);
 vm.runInContext(`
 this.Image=function(){this.width=160;this.height=160;};
 Object.defineProperty(Image.prototype,'src',{set:function(){this.onload();}});
 this.FileReader=function(){};FileReader.prototype.readAsDataURL=function(){this.result='data:image/jpeg;base64,AA==';this.onload();};
 this.document={createElement:function(){var x={};x.getContext=function(){return {drawImage:function(){},transform:function(){},getImageData:function(){var p=new Uint8ClampedArray(x.width*x.height*4);for(var i=3;i<p.length;i+=4)p[i]=255;return {data:p};}};};return x;}};
 this.Worker=function(){var that=this;this.terminate=function(){};setTimeout(function(){that.onmessage({data:{type:'ready'}});},0);};
 Worker.prototype.postMessage=function(m){var that=this;setTimeout(function(){that.onmessage({data:{type:'result',id:m.id,descriptor:Array(128).fill(.1)}});},delay);};
 this.delay=20;
 `,c);
 vm.runInContext(fs.readFileSync('legacy-face.js','utf8').replace('}(window));','w.__faceTest={jpegOrientation:jpegOrientation,orient:orient};}(window));'),c);
 const exif=Uint8Array.from([255,216,255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0,255,217]);
 c.exif=exif.buffer;const meta=vm.runInContext('__faceTest.jpegOrientation(exif)',c);assert.equal(meta.value,6);assert.equal(meta.offset,30);assert.equal(meta.little,true);
 const rotated=vm.runInContext('var z=document.createElement("canvas");z.width=200;z.height=100;__faceTest.orient(z,6)',c);assert.equal(rotated.width,100);assert.equal(rotated.height,200);
 const run=()=>vm.runInContext("tatameFace.recognize({size:100},function(){})",c);
 const result=await run();assert.equal(result.length,128);
 c.delay=5200;const start=Date.now();await assert.rejects(run(),/5 segundos/);assert(Date.now()-start<5400);
 await new Promise(r=>setTimeout(r,300));c.delay=20;assert.equal((await run()).length,128);
 console.log('PASS EXIF, 5-second deadline, ignored late result, recovery');
}
async function testWorker(){
 const c={console,performance:{now:()=>Date.now()},navigator:{userAgent:'iPad; CPU OS 9_3_5'},setTimeout,clearTimeout};
 c.self=c;vm.createContext(c);
 c.asset=url=>Array.from(fs.readFileSync(path.join(root,'dist',url.split('?')[0])));
 vm.runInContext(`
 this.Symbol=undefined;this.TextDecoder=undefined;this.TextEncoder=undefined;this.fetch=undefined;
 [Float32Array,Int32Array,Uint8Array,Uint16Array,Uint32Array,Int8Array,Int16Array,Float64Array,Uint8ClampedArray].forEach(function(C){C.from=undefined;['fill','slice','map','forEach','reduce','every','some'].forEach(function(k){C.prototype[k]=undefined;});});
 Number.isInteger=undefined;Number.isFinite=undefined;Number.isNaN=undefined;Math.sign=undefined;Math.trunc=undefined;Math.log1p=undefined;
 Object.assign=undefined;Array.from=undefined;String.prototype.startsWith=undefined;String.prototype.endsWith=undefined;String.prototype.repeat=undefined;
 var nativeDefine=Object.defineProperty;
 Object.defineProperty=function(target,key,descriptor){if(typeof target==='function'&&key==='name'&&descriptor.configurable===true){var d=Object.getOwnPropertyDescriptor(target,'name');if(d&&d.configurable)nativeDefine(target,'name',{configurable:false});}return nativeDefine(target,key,descriptor);};
 this.XMLHttpRequest=function(){};XMLHttpRequest.prototype.open=function(method,url){this.url=url;};XMLHttpRequest.prototype.send=function(){var a=asset(this.url);this.status=200;this.response=new Uint8Array(a).buffer;this.onload();};
 `,c);
 c.importScripts=url=>vm.runInContext(fs.readFileSync(path.join(root,'dist',url.split('?')[0]),'utf8'),c,{filename:url});
 let resolveMessage;const received=()=>new Promise(r=>{resolveMessage=r;});c.postMessage=m=>resolveMessage(m);
 const ready=received();vm.runInContext(fs.readFileSync('legacy-face-worker.js','utf8'),c,{filename:'legacy-face-worker.js'});assert.equal((await ready).type,'ready');
 const blank=new Uint8ClampedArray(160*160*4);for(let i=3;i<blank.length;i+=4)blank[i]=255;
 const response=received();c.onmessage({data:{type:'analyze',id:1,width:160,height:160,pixels:blank.buffer}});
 const m=await response;assert.equal(m.type,'error');assert.match(m.message,/Nenhum rosto encontrado/);
 const vec=await vm.runInContext(`(function(){var tf=faceapi.tf,rgb=new Int32Array(150*150*3);for(var i=0;i<rgb.length;i++)rgb[i]=i*17%256;var input=tf.tensor3d(rgb,[150,150,3],'int32');return faceapi.nets.faceRecognitionNet.computeFaceDescriptor(input).then(function(d){input.dispose();return Array.prototype.slice.call(d);});}())`,c);
 assert.equal(vec.length,128);assert(vec.every(Number.isFinite));assert(vec.some(v=>v!==0));
 console.log('PASS worker, CPU model, legacy Safari compatibility, rejected blank photo, finite descriptor');
}
(async()=>{await testWorker();await testMain();})().catch(e=>{console.error(e);process.exitCode=1;});
