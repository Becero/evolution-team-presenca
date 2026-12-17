const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const nodes={},timers=new Map(),listeners={},requests=[];let timerId=0;
const node=id=>nodes[id]??={hidden:true,textContent:'',className:'',value:'',querySelectorAll(){return []},removeAttribute(k){delete this[k]}};
const photo='data:image/jpeg;base64,/9j/AAAA';
let reply={firstName:'Luis',session:'Noite',photo,duplicate:false};
const c={console,document:{getElementById:node,hidden:false,addEventListener(t,f){listeners[t]=f}},window:{addEventListener(t,f){listeners[t]=f}},sessionStorage:{getItem(){return null}},setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId},clearTimeout(id){timers.delete(id)},fetch:async(path,opt)=>{
 const payload=opt.body?JSON.parse(opt.body):null;requests.push({path,payload});
 return {ok:true,json:async()=>path.endsWith('/me')?{authenticated:true}:reply};
}};
vm.runInNewContext(fs.readFileSync('terminal.js','utf8'),c);
function tap(key){node('pad').onclick({target:{getAttribute:()=>key}});}
async function mark(){for(const key of '12345678901')tap(key);tap('ok');await tick();}
(async()=>{
 await tick();assert(!node('kiosk').hidden);
 await mark();assert.equal(requests.at(-1).payload.includePhoto,true);
 assert.equal(node('receiptTitle').textContent,'Presença confirmada!');assert.equal(node('receiptName').textContent,'Luis');
 assert.equal(node('receiptPhoto').src,photo);assert.equal(node('receiptPhoto').hidden,false);
 tap('1');assert(node('receipt').hidden);assert.equal(node('receiptPhoto').src,undefined);
 node('clear').onclick();reply={firstName:'Outro',session:'Manhã',duplicate:true};await mark();
 assert.equal(node('receiptTitle').textContent,'Presença já registrada');assert(node('receiptPhoto').hidden);assert(!node('receiptFallback').hidden);
 const expiry=[...timers.values()].find(t=>t.ms===5000);assert(expiry);expiry.fn();assert(node('receipt').hidden);assert.equal(node('receiptName').textContent,'');
 reply={firstName:'Teste',session:'Extra',photo:'https://example.invalid/photo'};await mark();
 assert(node('receiptPhoto').hidden);assert(!node('receiptFallback').hidden);
 c.document.hidden=true;listeners.visibilitychange();assert(node('receipt').hidden);
 console.log('PASS modern terminal confirmation, photo opt-in, no-photo/invalid fallback, duplicate, automatic and next-digit clearing');
})().catch(e=>{console.error(e);process.exitCode=1});
