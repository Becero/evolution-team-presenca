const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function mount(page,script,deny=false){
 const html=fs.readFileSync(page,'utf8'),nodes=new Map(),requests=[];
 let teachers=[{id:'j',username:'jabbar',display_name:'Jabbar',role:'admin'}],configured=['j'];
 function node(){return {children:[],dataset:{},attributes:{},value:'',hidden:false,disabled:false,append(...children){this.children.push(...children)},set textContent(v){this.text=v;this.children=[]},get textContent(){return this.text||''},setAttribute(k,v){this.attributes[k]=v},focus(){this.focused=true},querySelector(){return this.submit||(this.submit=node())},reset(){for(const id of this.fields||[])nodes.get(id).value=''}}}
 for(const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)){const n=node();n.hidden=/\bhidden\b/.test(match[0]);n.disabled=/\bdisabled\b/.test(match[0]);nodes.set(match[1],n);}
 const el=id=>{if(id==='adminPage'&&!nodes.has(id))return null;assert(nodes.has(id),'Unexpected element: '+id);return nodes.get(id)};
 for(const [form,fields] of [['newUser',['username','displayName','password']],['terminalForm',['terminalTeacherId','terminalPassword']],['auditFilters',['filterActor','filterStudent','filterAction','filterFrom','filterTo']]])if(nodes.has(form))el(form).fields=fields;
 async function fetch(path,options){
  const body=options.body?JSON.parse(options.body):{};requests.push({path,method:options.method,body});
  if(deny)return {ok:false,json:async()=>({error:'Acesso negado'})};
  let result={ok:true};
  if(path==='/api/auth/teachers'){if(options.method==='POST')teachers.push({id:'a',username:body.username,display_name:body.displayName,role:body.role});else result={teachers:[...teachers]};}
  else if(path==='/api/terminal/admin/list')result={configured:[...configured]};
  else if(path==='/api/terminal/admin/configure')configured.push(body.teacherId);
  else if(path==='/api/terminal/admin/revoke')configured=configured.filter(id=>id!==body.teacherId);
  else if(path==='/api/audit/list')result={rows:[{actor:'admin',action:'cadastro_aprovado',studentName:'Aluno A',occurred_at:1760000000}],filters:{actors:['admin'],actions:['cadastro_aprovado'],students:[{id:'a',name:'Aluno A'}]},namesAvailable:true,next:null};
  else if(path==='/api/enrollment/admin/list')result={students:[]};
  else if(path==='/api/enrollment/group/admin/list')result={active:false,pending:[]};
  else throw Error('Unexpected API: '+path);
  return {ok:true,json:async()=>result};
 }
 const location={href:page};vm.runInNewContext(fs.readFileSync(script,'utf8'),{document:{getElementById:el,createElement:node},fetch,confirm:()=>true,Intl,Date,location});
 return {el,requests,location};
}
(async()=>{
 const {el,requests}=mount('usuarios.html','users-ui.js');await tick();
 assert(!el('usersPanel').hidden);assert(el('newUser').hidden);assert(el('terminalForm').hidden);
 assert.equal(el('users').children.length,1);assert(!requests.some(r=>r.path.includes('/audit/')));
 el('addUser').onclick();assert(!el('newUser').hidden);assert.equal(el('username').value,'');el('password').value='temp';el('cancelUser').onclick();assert(el('newUser').hidden);assert.equal(el('password').value,'');
 el('addUser').onclick();el('username').value='novo';el('displayName').value='Novo';el('password').value='Test-1234';
 await el('newUser').onsubmit({preventDefault(){}});assert(el('newUser').hidden);assert.equal(el('users').children.length,2);assert.equal(el('password').value,'');
 const configure=el('users').children[1].children[1].children[0];
 el('addUser').onclick();configure.onclick();assert(el('newUser').hidden);assert(!el('terminalForm').hidden);
 assert.equal(el('terminalTeacherId').value,'a');el('terminalPassword').value='Code-1234';
 await el('terminalForm').onsubmit({preventDefault(){}});assert(el('terminalForm').hidden);assert.equal(el('terminalPassword').value,'');
 const revoke=el('users').children[1].children[1].children[1];await revoke.onclick();assert.equal(el('users').children[1].children[1].children.length,1);
 const audit=mount('auditoria.html','audit-ui.js');await tick();assert(!audit.el('auditPanel').hidden);assert(audit.requests.every(r=>r.path==='/api/audit/list'));assert.equal(audit.el('entries').children[0].children[2].textContent,'Aluno A');
 audit.el('filterActor').value='admin';audit.el('auditFilters').onsubmit({preventDefault(){}});await tick();assert.equal(audit.requests.at(-1).body.actor,'admin');
 for(const [page,script,panel] of [['usuarios.html','users-ui.js','usersPanel'],['auditoria.html','audit-ui.js','auditPanel']]){const denied=mount(page,script,true);await tick();assert(denied.el(panel).hidden);assert(!denied.el('status').hidden);}
 for(const [page,script] of [['usuarios.html','users-ui.js'],['auditoria.html','audit-ui.js'],['convites.html','enrollment.js']]){
  const ok=mount(page,script);await tick();assert(!ok.el('tatameLogo').disabled,page);ok.el('tatameLogo').onclick();assert.equal(ok.location.href,'/?view=overview');
  const denied=mount(page,script,true);await tick();assert(denied.el('tatameLogo').disabled,page);denied.el('tatameLogo').onclick();assert.equal(denied.location.href,page);
 }
 console.log('PASS logo navigation only after authorization on all administrative pages');
 console.log('PASS isolated screens, user create/cancel, terminal configure/revoke, audit filters, access denied');
})().catch(e=>{console.error(e);process.exitCode=1});
