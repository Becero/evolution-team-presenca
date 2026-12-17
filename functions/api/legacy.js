import {bad,body,response,requireTeacher,throttle,username,verifyPassword,protectPasswordHash,digest,b64,unb64,random} from "../_lib/auth.js";
import {readSnapshot,writeSnapshot} from "./base.js";
import {normalizeAttendance,sessionAt,attendanceLabel} from "../_lib/attendance.js";
import {recordAudit} from "../_lib/audit.js";
const enc=new TextEncoder(),dec=new TextDecoder(),COOKIE="et_legacy";
export function sameOrigin(request){
 const origin=request.headers.get("Origin");
 // The old Safari may omit Origin on same-origin requests. The custom header
 // cannot be sent cross-origin without a CORS preflight (not allowed here).
 return request.headers.get("X-Tatame-Legacy")==="1"&&(!origin||origin===new URL(request.url).origin);
}
function token(request){return (request.headers.get("Cookie")||"").match(/(?:^|;\s*)et_legacy=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]||null}
export function terminalTokenHash(value){return digest("tatame-legacy-session-v1|"+value)}
export function terminalCookie(value,age=28800){return COOKIE+"="+value+"; Path=/api/legacy; HttpOnly; Secure; SameSite=Strict; Max-Age="+age}
export async function terminalSession(request,env){
 const t=token(request);if(!t)return null;
 const hash=await terminalTokenHash(t);
 const scoped=await env.DB.prepare("SELECT s.teacher_id FROM terminal_code_sessions s JOIN terminal_codes c ON c.teacher_id=s.teacher_id AND c.version=s.code_version JOIN teachers t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND t.active=1").bind(hash).first();
 if(scoped)return scoped;
 // Existing sessions from previous versions remain valid only until their original expiry.
 return env.DB.prepare("SELECT s.teacher_id FROM sessions s JOIN teachers t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND t.active=1").bind(hash).first();
}
async function wrapKey(env){
 if(typeof env.TATAME_VAULT_KEY!=="string"||env.TATAME_VAULT_KEY.length<43)throw Error("Missing vault key");
 const material=await crypto.subtle.digest("SHA-256",enc.encode("tatame-legacy-wrap-v1|"+env.TATAME_VAULT_KEY));
 return crypto.subtle.importKey("raw",material,"AES-GCM",false,["encrypt","decrypt"]);
}
async function importKey(raw){return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"])}
function decodeCipher(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0))}
function encodeCipher(value){
 const bytes=new Uint8Array(value);let s="";
 for(let offset=0;offset<bytes.length;offset+=8192)s+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
 return btoa(s);
}
export async function decrypt(envelope,key){
 const data=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(envelope.iv)},key,decodeCipher(envelope.data))));
 if(!Array.isArray(data.people)||!Array.isArray(data.logs))throw Error("Invalid base");
 return data;
}
export async function encrypt(data,key,salt){
 const iv=random(12),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(JSON.stringify(data)));
 return JSON.stringify({salt,iv:Array.from(iv),data:encodeCipher(cipher)});
}
export async function snapshot(env){
 const r=await readSnapshot(env);if(!r.ok)return {error:r};
 const current=await r.json();
 if(!current.envelope||!current.revision)return {error:bad("Base ainda não configurada. Abra o painel do professor primeiro.",409)};
 return {revision:current.revision,envelope:JSON.parse(current.envelope)};
}
export async function storedKey(env,envelope){
 const row=await env.DB.prepare("SELECT salt,iv,wrapped_key FROM legacy_terminal_key WHERE id=1").first();
 if(!row||row.salt!==JSON.stringify(envelope.salt))return null;
 return importKey(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(row.iv),additionalData:enc.encode(row.salt)},await wrapKey(env),unb64(row.wrapped_key)));
}
export async function setup({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const input=await body(request);
 if(typeof input?.key!=="string"||!(/^[A-Za-z0-9_-]{43}$/).test(input.key))return bad("Chave inválida.");
 const current=await snapshot(env);if(current.error)return current.error;
 const raw=unb64(input.key),salt=JSON.stringify(current.envelope.salt);
 if(raw.length!==32)return bad("Chave inválida.");
 try{await decrypt(current.envelope,await importKey(raw))}catch(e){return bad("A base mudou. Atualize o painel e tente novamente.",409)}
 const iv=random(12),wrapped=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(salt)},await wrapKey(env),raw);
 await env.DB.prepare("INSERT INTO legacy_terminal_key(id,salt,iv,wrapped_key) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET salt=excluded.salt,iv=excluded.iv,wrapped_key=excluded.wrapped_key").bind(salt,b64(iv),b64(wrapped)).run();
 await recordAudit(env,auth.user.username,"terminal_antigo_configurado");
 return response({ok:true});
}
export async function login({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"teacher"))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 const input=await body(request),user=username(input?.username),password=input?.password;
 if(!user||typeof password!=="string"||password.length>256)return bad("Informe usuário e senha.");
 const row=await env.DB.prepare("SELECT id,password_salt,password_hash FROM teachers WHERE username=? AND active=1").bind(user).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash,env.TATAME_VAULT_KEY))return bad("Usuário ou senha inválidos.",401);
 if(row.password_hash.startsWith("v2$")){
  const protectedHash=await protectPasswordHash(row.password_hash,row.password_salt,env.TATAME_VAULT_KEY);
  const changed=await env.DB.prepare("UPDATE teachers SET password_hash=? WHERE id=? AND password_hash=? AND active=1").bind(protectedHash,row.id,row.password_hash).run();
  if(changed.meta.changes!==1)return bad("Acesso alterado. Tente novamente.",409);
 }
 const prepared=await env.DB.prepare("SELECT id FROM legacy_terminal_key WHERE id=1").first();
 if(!prepared)return bad("Professor: ative o terminal antigo no painel, em Configurações.",409);
 const t=b64(random(32));
 // Domain separation: even a copied legacy token is not accepted by the admin API.
 await env.DB.prepare("INSERT INTO sessions(token_hash,teacher_id,expires_at) VALUES(?,?,unixepoch()+28800)").bind(await terminalTokenHash(t),row.id).run();
 await recordAudit(env,user,"terminal_antigo_ativado");
 return response({ok:true},200,{"Set-Cookie":terminalCookie(t)});
}
export async function me({request,env}){return response({authenticated:!!await terminalSession(request,env)})}
export async function logout({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 const t=token(request);if(t){const hash=await terminalTokenHash(t);await env.DB.batch([env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(hash),env.DB.prepare("DELETE FROM terminal_code_sessions WHERE token_hash=?").bind(hash)]);}
 return response({ok:true},200,{"Set-Cookie":terminalCookie("",0)});
}
export function clock(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const m=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return {day:m.year+"-"+m.month+"-"+m.day,time:(m.hour==="24"?"00":m.hour)+":"+m.minute};
}
export function validDescriptor(v){return Array.isArray(v)&&v.length===128&&v.every(n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=2)&&v.some(n=>n!==0)}
export function faceDistance(a,b){return Math.sqrt(a.reduce((n,x,i)=>n+(x-b[i])**2,0))}
export function findFace(people,descriptor){
 const matches=people.filter(p=>validDescriptor(p.face)).map(p=>({p,d:faceDistance(p.face,descriptor)})).sort((a,b)=>a.d-b.d);
 return matches.length&&matches[0].d<0.45&&(!matches[1]||matches[1].d-matches[0].d>0.08)?[matches[0].p]:[];
}
// Return only a bounded, existing JPEG from the matched student's profile, on request.
function receiptPhoto(value){
 if(typeof value!=="string"||value.length>34000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
 try{const bytes=atob(value.slice(23));return bytes.length>100&&bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216&&bytes.charCodeAt(2)===255&&bytes.charCodeAt(bytes.length-2)===255&&bytes.charCodeAt(bytes.length-1)===217?value:null;}catch{return null}
}
export async function mark({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 if(!await terminalSession(request,env))return bad("Sessão expirada. Peça ao professor para ativar o terminal.",401);
 if(!await throttle(request,env,"legacy-mark",150))return bad("Muitas tentativas. Aguarde alguns minutos.",429);
 const input=await body(request),cpf=input?.cpf,facial=input?.descriptor!==undefined;
 if(facial?!validDescriptor(input.descriptor):typeof cpf!=="string"||!/^[0-9]{11}$/.test(cpf))return bad(facial?"Biometria inválida. Tente outra foto.":"Digite os 11 números do CPF.");
 const {day,time}=clock();
 for(let attempt=0;attempt<4;attempt++){
  const current=await snapshot(env);if(current.error)return current.error;
  const key=await storedKey(env,current.envelope);
  if(!key)return bad("Professor: reative o terminal antigo no painel.",409);
  const data=await decrypt(current.envelope,key);
  const hits=facial?findFace(data.people,input.descriptor):data.people.filter(p=>String(p.cpf||"").replace(/\D/g,"")===cpf);
  if(hits.length!==1)return bad(facial?"Rosto não reconhecido. Tente outra foto ou use o CPF.":"CPF não reconhecido. Procure o professor.",404);
  const p=hits[0],logs=normalizeAttendance(data.logs),sessionId=sessionAt(day,time,logs);
  const result={ok:true,firstName:String(p.name||"Aluno").trim().split(/\s+/)[0],session:attendanceLabel({sessionId})};
  if(input.includePhoto===true){const photo=receiptPhoto(p.photo);if(photo)result.photo=photo;}
  if(logs.some(l=>l.id===p.id&&l.day===day&&l.sessionId===sessionId))return response({...result,duplicate:true});
  data.logs=normalizeAttendance(logs.concat({id:p.id,day,time,method:facial?"Facial":"CPF",sessionId}));
  const written=await writeSnapshot(env,await encrypt(data,key,current.envelope.salt),current.revision);
  if(written.status===409)continue;
  if(!written.ok)return written;
  return response({...result,duplicate:false});
 }
 return bad("Base ocupada. Tente novamente; não foi possível confirmar a presença.",409);
}
