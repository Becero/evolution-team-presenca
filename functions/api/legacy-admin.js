import {bad,body,response,throttle,username,verifyPassword,protectPasswordHash,digest,b64,random} from "../_lib/auth.js";
import {sameOrigin,snapshot,storedKey,decrypt,encrypt,clock,validDescriptor,faceDistance} from "./legacy.js";
import {writeSnapshot} from "./base.js";
import {normalizeAttendance,attendanceLabel,rawAttendance} from "../_lib/attendance.js";
import {auditEntry,recordAudit,clientAudit} from "../_lib/audit.js";
const cookieName="et_legacy_admin",ttl=900;
export const belts=['Branca','Cinza e branca','Cinza','Cinza e preta','Amarela e branca','Amarela','Amarela e preta','Laranja e branca','Laranja','Laranja e preta','Verde e branca','Verde','Verde e preta','Azul','Roxa','Marrom','Preta','Vermelha e preta','Vermelha e branca','Vermelha'];
const fields={name:100,phone:24,landline:24,birthDate:10,rg:24,fpjjNo:35,fpjjYear:4,registrationNo:30,instructor:100,academyStart:10,medication:500,email:120,cep:9,street:120,number:12,complement:80,district:80,city:80,startDate:10,belt:30,currentDegree:2,uf:2,bloodType:10,cpf:14};
const ufs="AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "),bloodTypes=["A+","A-","B+","B-","AB+","AB-","O+","O-","Não sei"];
function token(request){return (request.headers.get("Cookie")||"").match(/(?:^|;\s*)et_legacy_admin=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]||null}
function hash(t){return digest("tatame-legacy-admin-v1|"+t)}
function cookie(t,age=ttl){return cookieName+"="+t+"; Path=/api/legacy/admin; HttpOnly; Secure; SameSite=Strict; Max-Age="+age}
async function adminUser(request,env){
 const t=token(request);if(!t)return null;
 return env.DB.prepare("SELECT t.id,t.username FROM sessions s JOIN teachers t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND t.active=1 AND t.role='admin'").bind(await hash(t)).first();
}
async function authorized(request,env){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 const t=token(request);if(!t)return bad("Entre como administrador.",401);
 const user=await adminUser(request,env);
 return user?null:bad("Sessão administrativa expirada. Entre novamente.",401);
}
export async function login({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"teacher"))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 const input=await body(request),user=username(input?.username),password=input?.password;
 if(!user||typeof password!=="string"||password.length>256)return bad("Informe usuário e senha.");
 const row=await env.DB.prepare("SELECT id,password_salt,password_hash FROM teachers WHERE username=? AND active=1 AND role='admin'").bind(user).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash,env.TATAME_VAULT_KEY))return bad("Usuário ou senha inválidos.",401);
 if(row.password_hash.startsWith("v2$")){
  const protectedHash=await protectPasswordHash(row.password_hash,row.password_salt,env.TATAME_VAULT_KEY);
  const changed=await env.DB.prepare("UPDATE teachers SET password_hash=? WHERE id=? AND password_hash=? AND active=1").bind(protectedHash,row.id,row.password_hash).run();
  if(changed.meta.changes!==1)return bad("Acesso alterado. Tente novamente.",409);
 }
 const old=token(request);if(old)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await hash(old)).run();
 const t=b64(random(32));
 await env.DB.prepare("INSERT INTO sessions(token_hash,teacher_id,expires_at) VALUES(?,?,unixepoch()+900)").bind(await hash(t),row.id).run();
 await recordAudit(env,user,"login_professor");
 return response({ok:true},200,{"Set-Cookie":cookie(t)});
}
export async function logout({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 const t=token(request);if(t)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await hash(t)).run();
 return response({ok:true},200,{"Set-Cookie":cookie("",0)});
}
async function currentBase(env){
 const current=await snapshot(env);if(current.error)return current;
 const key=await storedKey(env,current.envelope);if(!key)return {error:bad("Ative o terminal antigo pelo painel do computador.",409)};
 return {...current,key,data:await decrypt(current.envelope,key)};
}
function shortStudent(p){return {id:p.id,name:p.name,cpf:p.cpf||"",registrationNo:p.registrationNo||p.sourceId||"",belt:p.belt||"",hasFace:validDescriptor(p.face)}}
export async function read({request,env}){
 const err=await authorized(request,env);if(err)return err;
 const current=await currentBase(env);if(current.error)return current.error;
 return response({today:clock().day,people:current.data.people.map(shortStudent),logs:normalizeAttendance(current.data.logs).map(l=>({id:l.id,day:l.day,time:l.time,method:l.method,sessionId:l.sessionId,session:attendanceLabel(l)}))});
}
export async function detail({request,env}){
 const err=await authorized(request,env);if(err)return err;
 const input=await body(request),current=await currentBase(env);if(current.error)return current.error;
 const p=current.data.people.find(x=>x.id===input?.id);if(!p)return bad("Aluno não encontrado.",404);
 const student={id:p.id,hasFace:validDescriptor(p.face),graduations:p.graduations||{},degrees:p.degrees||[],photo:validPhoto(p.photo)?p.photo:""};
 for(const k of Object.keys(fields))student[k]=String(p[k]??"");
 if(!student.registrationNo)student.registrationNo=String(p.sourceId||"");
 return response({student,version:await digest(JSON.stringify(p))});
}
function validPhoto(v){return typeof v==="string"&&v.length<=34000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)}
function validDate(v,today){if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||v>today)return false;const d=new Date(v+"T12:00:00Z");return !isNaN(d)&&d.toISOString().slice(0,10)===v}
function normal(s){return String(s||"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}
function validate(input,old,today){
 const info={},values=input?.student;if(!values||typeof values!=="object")throw Error("Informe os dados do aluno.");
 for(const [k,max] of Object.entries(fields)){
  const value=values[k];if(value===undefined)continue;
  if(typeof value!=="string"||value.length>max)throw Error("Campo inválido: "+k);info[k]=value.trim();
 }
 const next={...old,...info};if(!next.name)throw Error("Informe o nome.");
 if(info.cpf!==undefined)next.cpf=info.cpf.replace(/\D/g,"")||old.cpf||"";
 if(next.cpf!==old.cpf&&next.cpf){
  if(!/^\d{11}$/.test(next.cpf)||/^(\d)\1{10}$/.test(next.cpf))throw Error("Informe um CPF válido com 11 dígitos.");
  for(let n=9;n<=10;n++){let sum=0;for(let j=0;j<n;j++)sum+=Number(next.cpf[j])*(n+1-j);if((sum*10%11)%10!==Number(next.cpf[n]))throw Error("CPF inválido. Confira os números.");}
 }
 if(!old.id&&!next.cpf)throw Error("Informe o CPF.");
 if(info.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.email))throw Error("E-mail inválido.");
 if([info.phone,info.landline].some(v=>v&&!/^[+()\d\s.-]+$/.test(v)))throw Error("Confira os telefones.");
 if(info.fpjjYear&&!/^\d{4}$/.test(info.fpjjYear))throw Error("Ano F.P.J.J. inválido.");
 if(info.cep&&!/^\d{5}-?\d{3}$/.test(info.cep))throw Error("CEP inválido.");
 for(const k of ["birthDate","startDate","academyStart"])if(info[k]&&!validDate(info[k],today))throw Error("Data inválida: "+k);
 if(info.belt&&!belts.includes(info.belt)||info.uf&&!ufs.includes(info.uf)||info.bloodType&&!bloodTypes.includes(info.bloodType)||info.currentDegree&&!/^(?:[0-9]|10)$/.test(info.currentDegree))throw Error("Verifique faixa, grau, estado e tipo sanguíneo.");
 if(next.currentDegree&&!next.belt)throw Error("Informe a faixa para cadastrar o grau.");
 if(values.graduations!==undefined){
  if(!values.graduations||typeof values.graduations!=="object"||Array.isArray(values.graduations))throw Error("Graduações inválidas.");
  for(const [k,v] of Object.entries(values.graduations))if(!belts.includes(k)||!validDate(v,today))throw Error("Data de graduação inválida.");
  next.graduations=values.graduations;
 }
 if(values.degrees!==undefined){
  if(!Array.isArray(values.degrees)||values.degrees.length>100)throw Error("Graus inválidos.");
  const already=new Set();for(const d of values.degrees){const k=d?.belt+"|"+d?.degree;if(!belts.includes(d?.belt)||!/^(?:[1-9]|10)$/.test(String(d?.degree))||!validDate(d?.date,today)||already.has(k))throw Error("Confira as datas, faixas e graus.");already.add(k);}
  next.degrees=values.degrees;
 }
 if(values.photo!==undefined){if(values.photo!==""&&!validPhoto(values.photo))throw Error("Foto inválida.");next.photo=values.photo;}
 if(values.face!==undefined){if(!validDescriptor(values.face))throw Error("Biometria inválida.");next.face=values.face;}
 next.paymentDay=10;delete next.pin;
 return next;
}
export async function save({request,env}){
 const err=await authorized(request,env);if(err)return err;
 const actor=await adminUser(request,env);if(!actor)return bad("Sessão expirada.",401);
 const input=await body(request,96000);if(!input||typeof input.id!=="string"||input.id.length>128)return bad("Cadastro inválido.");
 const today=clock().day,id=input.id||crypto.randomUUID();
 for(let attempt=0;attempt<4;attempt++){
  const current=await currentBase(env);if(current.error)return current.error;
  const i=current.data.people.findIndex(p=>p.id===id),old=i<0?{}:current.data.people[i];
  if(input.id&&(i<0||typeof input.version!=="string"||input.version!==await digest(JSON.stringify(old))))return bad("Cadastro alterado em outro aparelho. Reabra a ficha.",409);
  let next;try{next=validate(input,old,today)}catch(e){return bad(e.message)}
  next.id=id;
  if(current.data.people.some(p=>p.id!==id&&((next.cpf&&String(p.cpf||"").replace(/\D/g,"")===next.cpf)||(next.registrationNo&&normal(p.registrationNo||p.sourceId)===normal(next.registrationNo)))))return bad("CPF ou número de cadastro já em uso.",409);
  if(input.student.face!==undefined&&current.data.people.some(p=>p.id!==id&&validDescriptor(p.face)&&faceDistance(p.face,next.face)<0.45))return bad("Rosto semelhante a outro cadastro. Revise a foto.",409);
  if(i<0)current.data.people.push(next);else current.data.people[i]=next;
  const written=await writeSnapshot(env,await encrypt(current.data,current.key,current.envelope.salt),current.revision,null,[auditEntry(actor.username,i<0?"cadastro_criado":"cadastro_editado",id)]);
  if(written.status===409)continue;if(!written.ok)return written;
  return response({ok:true,id});
 }
 return bad("Base ocupada. Tente novamente.",409);
}

export async function mergeJabbar({request,env}){
 const err=await authorized(request,env);if(err)return err;
 const actor=await adminUser(request,env);if(!actor)return bad("Sessão expirada.",401);
 const input=await body(request);if(input?.confirmed!==true)return bad("Confirme a unificação.");
 for(let attempt=0;attempt<4;attempt++){
  const current=await currentBase(env);if(current.error)return current.error;
  const first=current.data.people.filter(p=>normal(p.name)==="jabbar"),second=current.data.people.filter(p=>normal(p.name)==="prof jabbar");
  if(first.length!==1||second.length!==1)return bad("Cadastros não encontrados ou já unificados.",409);
  const a=first[0],b=second[0];
  if(a.cpf&&b.cpf&&String(a.cpf).replace(/\D/g,"")!==String(b.cpf).replace(/\D/g,""))return bad("Os CPFs são diferentes. Confira antes de unificar.",409);
  const next={...a};for(const k of Object.keys(b))if(!["id","name","cpf","photo","face","pin","graduations","degrees"].includes(k)&&!next[k]&&b[k])next[k]=b[k];
  next.graduations={...(b.graduations||{}),...(a.graduations||{})};
  next.degrees=(a.degrees||[]).concat((b.degrees||[]).filter(d=>!(a.degrees||[]).some(x=>x.belt===d.belt&&String(x.degree)===String(d.degree))));
  current.data.people=current.data.people.filter(p=>p.id!==b.id).map(p=>p.id===a.id?next:p);
  current.data.logs=normalizeAttendance(rawAttendance(current.data.logs).map(l=>l.id===b.id?{...l,id:a.id}:l));
  const written=await writeSnapshot(env,await encrypt(current.data,current.key,current.envelope.salt),current.revision,null,[auditEntry(actor.username,"cadastros_unificados")]);
  if(written.status===409)continue;if(!written.ok)return written;return response({ok:true});
 }
 return bad("Base ocupada. Tente novamente.",409);
}

export async function auditEvent({request,env}){
 const err=await authorized(request,env);if(err)return err;const actor=await adminUser(request,env);if(!actor)return bad("Sessão expirada.",401);
 const item=clientAudit(await body(request));if(!item)return bad("Evento inválido.");await recordAudit(env,actor.username,item.action,"",item.detail);return response({ok:true});
}
