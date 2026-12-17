/* Public app shell only. Authenticated API responses and student data are never cached here. */
const CACHE='tatame-offline-__ASSET_VERSION__';
const ASSETS=__ASSET_LIST__;
const urls=ASSETS.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('tatame-offline-')&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
function timedNetwork(request){return Promise.race([fetch(request),new Promise((_,reject)=>setTimeout(()=>reject(Error('offline')),5000))])}
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 const normalized=new URL(req.url);normalized.search='';normalized.hash='';
 const navigation=req.mode==='navigate',asset=urls.includes(normalized.href);
 // Enrollment and invitation pages require live connectivity, never substitute the kiosk shell.
 if(navigation&&!/^(?:\/|\/legacy)$/.test(url.pathname))return;
 if(!navigation&&!asset)return;
 event.respondWith((async()=>{
  try{const response=await timedNetwork(req);if(response.ok)return response}catch(e){}
  const cache=await caches.open(CACHE),fallback=await cache.match(navigation?new URL(/\/legacy(?:\.html)?\/?$/.test(url.pathname)?'legacy.html':'index.html',self.registration.scope).href:normalized.href);
  if(fallback&&fallback.redirected){const headers=new Headers(fallback.headers);headers.delete('content-encoding');headers.delete('content-length');headers.delete('location');return new Response(await fallback.arrayBuffer(),{status:200,headers});}
  return fallback||new Response('Tatame indisponível offline neste aparelho.',{status:503});
 })());
});
