const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const listeners={},nodes={},timers=new Map(),requests=[];
let timerId=0,stops=0,preparations=0;
const c={console,setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}};
c.window=c;c.document={
 getElementById(id){return nodes[id]||(nodes[id]=node(id));},
 getElementsByTagName(tag){assert.equal(tag,'main');return [main];},
 addEventListener(type,fn,capture){(listeners[type]||(listeners[type]=[])).push({fn,capture});}
};
function node(id){return {id,tagName:'DIV',className:'',textContent:'',value:'',attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]},getAttribute(k){return this.attrs[k]||null},getElementsByTagName(){return keys}}}
const main=node('main'),pad=c.document.getElementById('pad'),keys='1234567890'.split('').concat(['del','ok']).map(key=>{const n=node(key);n.tagName='BUTTON';n.attrs['data-key']=key;n.parentNode=pad;n.click=()=>click(n,0);return n;});
function emit(type,event){for(const h of listeners[type]||[]){h.fn(event);if(event.stopped)break;}}
function click(n,detail){const e={target:n,detail,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}};emit('click',e);if(!e.stopped&&!n.disabled)pad.onclick(e);return e;}
function touch(n,move=0){const point={identifier:1,clientX:100,clientY:100};const e=(touches,changedTouches)=>({target:n,touches,changedTouches,cancelable:true,preventDefault(){this.prevented=true}});emit('touchstart',e([point],[]));assert.equal(n.attrs['data-pressed'],'1');const end={...point,clientX:100+move};if(move)emit('touchmove',e([end],[]));const t=e([],[end]);emit('touchend',t);assert.equal(n.attrs['data-pressed'],undefined);return t;}
c.tatameFace={stop(){stops++},observe(fn){fn('Facial: preparação ao abrir a câmera.')},prepare(){preparations++}};
c.XMLHttpRequest=function(){this.open=(method,path)=>{this.path=path};this.setRequestHeader=()=>{};this.send=(body)=>{requests.push({path:this.path,body});this.status=200;this.readyState=4;this.responseText=JSON.stringify(this.path.endsWith('/me')?{authenticated:true}:{firstName:'Teste',session:'Manhã',photo:'data:image/jpeg;base64,/9j/AAAA'});this.onreadystatechange();}};
vm.createContext(c);
for(const file of ['legacy-touch.js','legacy.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);
assert.equal(nodes.legacyLogo.disabled,true,'kiosk must not open admin via logo');
assert.equal(preparations,0,'CPF terminal must not initialize CPU models on entry');
assert.equal(nodes.dots.textContent,'Digite o CPF');
assert(touch(keys[0]).prevented);assert.equal(nodes.dots.textContent,'1');
assert(touch(keys[1]).prevented);assert.equal(nodes.dots.textContent,'12');
assert(click(keys[0],1).stopped);assert(click(keys[1],1).stopped);assert.equal(nodes.dots.textContent,'12','delayed ghost clicks must not duplicate digits');
assert(!touch(keys[2],40).prevented);assert.equal(nodes.dots.textContent,'12','scroll must not type');
touch(keys[1]);assert.equal(nodes.dots.textContent,'122','rapid same key counts per tap');
touch(keys[10]);assert.equal(nodes.dots.textContent,'12');
for(const k of '345678901')touch(keys.find(n=>n.id===k));
assert.equal(nodes.dots.textContent,'123.456.789-01');
assert.equal(requests.length,1,'no network on typing');
touch(keys[11]);assert.equal(JSON.parse(requests[1].body).cpf,'12345678901');assert.equal(nodes.dots.textContent,'Digite o CPF');
assert.equal(nodes.receiptTitle.textContent,'Presença confirmada!');assert.equal(nodes.receiptName.textContent,'Teste');assert.equal(nodes.receiptPhoto.hidden,false);assert.equal(nodes.receiptPhoto.src,'data:image/jpeg;base64,/9j/AAAA');
click(keys[4],0);assert.equal(nodes.dots.textContent,'5','keyboard/assistive clicks still work');assert.equal(nodes.receipt.hidden,true);assert.equal(nodes.receiptPhoto.hidden,true);
const privacy=[...timers.values()].find(t=>t.ms===30000);assert(privacy);privacy.fn();assert.equal(nodes.dots.textContent,'Digite o CPF');
assert.equal(stops,0);assert.equal(preparations,0);
assert.deepEqual(JSON.parse(requests[1].body),{cpf:'12345678901',includePhoto:true});
assert.equal(nodes.facePhoto,undefined,'CPF-only screen must never access camera input');
assert.equal(nodes.cancelFace,undefined);
const html=fs.readFileSync('legacy.html','utf8');
const terminal=html.split('<section id="terminal"')[1].split('</section>')[0];
assert(!/facial|type="file"|facePhoto|cancelFace/i.test(terminal),'terminal contains no facial controls');
assert(html.includes('/legacy-face.js'),'facial engine remains available for enrollment');
const admin=fs.readFileSync('legacy-admin.js','utf8');
assert(admin.includes('enrollPhoto')&&admin.includes('tatameFace.recognize'),'enrollment remains available');
c.tatameLegacy.show('adminPanel');c.tatameLegacy.show('terminal');assert.equal(stops,1,'release facial resources after administration');
c.tatameLegacy.show('auth');c.document.getElementById('password').value='Synthetic-Test-Code';nodes.loginForm.onsubmit({preventDefault(){}});
assert.equal(requests.at(-1).path,'/api/terminal/activate');
assert.deepEqual(JSON.parse(requests.at(-1).body),{password:'Synthetic-Test-Code',device:'legacy'});
assert.equal(nodes.user,undefined,'terminal login no longer asks for username');
// The legacy logo only routes within an authenticated administrative session.
c.confirm=()=>true;c.addEventListener=()=>{};
c.tatameLegacy.request=(path,method,data,done)=>done(null,path==='admin/read'?{people:[],logs:[],today:'2026-12-17'}:{ok:true},200);
vm.runInContext(admin,c);nodes.adminFromTerminal.onclick();
assert.equal(nodes.legacyLogo.disabled,true);
nodes.adminUser.value='synthetic';nodes.adminPassword.value='synthetic';nodes.adminLogin.onsubmit({preventDefault(){}});
assert.equal(nodes.legacyLogo.disabled,false);assert.match(nodes.adminContent.innerHTML,/Visão geral/);
nodes.adminNav.onclick({target:{getAttribute:()=> 'data'}});assert.match(nodes.adminContent.innerHTML,/Importação e exportação/);
nodes.legacyLogo.onclick();assert.match(nodes.adminContent.innerHTML,/Visão geral/);
nodes.adminExit.onclick();assert.equal(nodes.legacyLogo.disabled,true);nodes.legacyLogo.onclick();assert.equal(nodes.adminContent.innerHTML,'');
console.log('PASS immediate touch, repeated taps, ghost click protection, scroll, keyboard, visible CPF, no digit requests, privacy reset, CPF-only terminal, facial enrollment preserved');
