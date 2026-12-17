const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const handlers={};
const cached=new Response('<html>offline shell</html>',{headers:{'Content-Type':'text/html','Content-Encoding':'gzip'}});
Object.defineProperty(cached,'redirected',{value:true});
const context={URL,Response,Headers,setTimeout(){},fetch(){return Promise.reject(Error('offline'));},caches:{open:async()=>({match:async()=>cached.clone()})},self:{registration:{scope:'https://example.test/'},location:{origin:'https://example.test'},addEventListener(type,fn){handlers[type]=fn;}}};
const raw=fs.readFileSync('sw.js','utf8').replace('__ASSET_VERSION__','test').replace('__ASSET_LIST__','["index.html","legacy.html","cadastro.html","convites.html","terminal.html","auditoria.html","usuarios.html"]');
vm.runInNewContext(raw,context);
function navigate(path){let response;handlers.fetch({request:{method:'GET',url:'https://example.test'+path,mode:'navigate'},respondWith(p){response=p;}});return response;}
(async()=>{
 for(const path of ['/cadastro','/cadastro.html','/convites','/convites.html','/auditoria','/auditoria.html','/usuarios','/usuarios.html','/terminal','/terminal.html','/legacy.html'])assert.equal(navigate(path),undefined,path+' must bypass SW navigation');
 // A real cached redirect retains its redirected flag; mock the returned instance.
 context.caches.open=async()=>({match:async()=>cached});
 const offline=await navigate('/');assert.equal(offline.redirected,false);assert.equal(offline.headers.get('content-encoding'),null);assert.equal(await offline.text(),'<html>offline shell</html>');
 console.log('PASS direct form URLs bypass service worker, offline shell recreates redirected cache response');
})().catch(e=>{console.error(e);process.exitCode=1;});
