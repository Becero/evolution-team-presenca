const vm=require('vm'),fs=require('fs'),assert=require('assert/strict'),path=require('path');
const root=process.cwd();
require('node:child_process').execFileSync(process.execPath,['cloudflare/build.mjs'],{stdio:'ignore'});
async function test(fail){
 const c={console,performance:{now:()=>Date.now()},navigator:{userAgent:'iPad; CPU OS 9_3_5'},setTimeout,clearTimeout,screen:{width:768,height:1024}};
 c.window=c;c.self=c;vm.createContext(c);
 vm.runInContext(`
 this.Symbol=undefined;this.TextDecoder=undefined;this.TextEncoder=undefined;this.fetch=undefined;
 Object.assign=undefined;Array.from=undefined;String.prototype.startsWith=undefined;String.prototype.endsWith=undefined;String.prototype.repeat=undefined;
 // Safari 9 function names could not be made configurable, including anonymous functions.
 var nativeDefine=Object.defineProperty;
 Object.defineProperty=function(target,key,descriptor){
   if(typeof target==='function'&&key==='name'&&descriptor.configurable===true){
    var d=Object.getOwnPropertyDescriptor(target,'name');
    if(d&&d.configurable)nativeDefine(target,'name',{configurable:false});
   }
   return nativeDefine(target,key,descriptor);
 };
 this.CanvasRenderingContext2D=function(){};this.HTMLImageElement=function(){};this.HTMLCanvasElement=function(){};this.HTMLVideoElement=function(){};this.ImageData=function(){};
 this.Image=function(){this.width=160;this.height=160;};
 Object.defineProperty(Image.prototype,'src',{set:function(){this.onload();}});
 this.FileReader=function(){};FileReader.prototype.readAsDataURL=function(){this.result='data:image/jpeg;base64,AA==';this.onload();};
 this.addEventListener=function(type,fn){this.errorHandler=fn;};this.removeEventListener=function(){};
 this.document={head:{appendChild:function(node){loadScript(node);}},createElement:function(name){
 if(name==='script')return {};
 var x=new HTMLCanvasElement();x.style={};x.getContext=function(kind){if(kind!=='2d')return null;return {drawImage:function(){},transform:function(){},getImageData:function(){var pixels=new Uint8ClampedArray(x.width*x.height*4);for(var i=3;i<pixels.length;i+=4)pixels[i]=255;return {data:pixels};}};};return x;
 }};
 this.XMLHttpRequest=function(){};
 XMLHttpRequest.prototype.open=function(method,url){this.url=url;};
 XMLHttpRequest.prototype.send=function(){var a=asset(this.url);this.status=200;this.response=new Uint8Array(a).buffer;this.onload();};
 `,c);
 c.asset=(url)=>Array.from(fs.readFileSync(path.join(root,url.split('?')[0])));
 c.loadScript=(node)=>{if(!fail){try{vm.runInContext(fs.readFileSync(path.join(root,'dist/model/face-api-legacy.min.js'),'utf8'),c,{filename:'face-api-legacy.min.js'});}catch(e){if(c.errorHandler)c.errorHandler({filename:'face-api-legacy.min.js',message:e.message});}}node.onload();};
 vm.runInContext(fs.readFileSync(path.join(root,'legacy-face.js'),'utf8').replace('}(window));','w.__faceTest={jpegOrientation:jpegOrientation,orient:orient};}(window));'),c);
 // EXIF orientation 6: little-endian TIFF; tag value offset is 30 bytes.
 const exif=Uint8Array.from([255,216,255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0,255,217]);
 c.exif=exif.buffer;const meta=vm.runInContext('__faceTest.jpegOrientation(exif)',c);assert.equal(meta.value,6);assert.equal(meta.offset,30);assert.equal(meta.little,true);
 const rotated=vm.runInContext('var z=document.createElement("canvas");z.width=200;z.height=100;__faceTest.orient(z,6)',c);assert.equal(rotated.width,100);assert.equal(rotated.height,200);
 try{await vm.runInContext("tatameFace.recognize({size:100},function(s){console.log(s);})",c);throw Error('unexpected face');}
 catch(e){console.log('RESULT',e.message);if(fail)assert.match(e.message,/F02/);else assert.match(e.message,/Nenhum rosto encontrado/);}
}
(async()=>{await test(false);await test(true);console.log('PASS immutable Function.name, EXIF orientation, CPU, models and controlled diagnostic');})().catch(e=>{console.error(e);process.exitCode=1;});
