import {bad,body,response,requireTeacher,originOK,throttle,digest,b64,random} from "../_lib/auth.js";
import {snapshot,storedKey,decrypt,encrypt,validDescriptor,faceDistance} from "./legacy.js";
import {writeSnapshot} from "./base.js";
import {auditEntry,recordAudit} from "../_lib/audit.js";
const TTL=7*86400;
export const digits=v=>String(v||"").replace(/\D/g,"");
export function validCPF(s){
 if(!/^\d{11}$/.test(s)||/^(\d)\1{10}$/.test(s))return false;
 for(let n=9;n<=10;n++){let sum=0;for(let j=0;j<n;j++)sum+=Number(s[j])*(n+1-j);if((sum*10%11)%10!==Number(s[n]))return false;}
 return true;
}
export function validPhoto(value){
 if(typeof value!=="string"||value.length>34000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(23));return bytes.length>100&&bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216&&bytes.charCodeAt(2)===255&&bytes.charCodeAt(bytes.length-2)===255&&bytes.charCodeAt(bytes.length-1)===217;}catch{return false}
}
function origin(request){return originOK(request)&&request.headers.get("X-Tatame-Enrollment")==="1";}
async function admin(request,env){
 if(!origin(request))return bad("Origem não autorizada.",403);
 return (await requireTeacher(request,env,"admin")).error||null;
}
export async function currentBase(env){
 const current=await snapshot(env);if(current.error)return current;
 const key=await storedKey(env,current.envelope);
 if(!key)return {error:bad("Ative o terminal antigo pelo painel do professor antes de gerar convites.",409)};
 return {...current,key,data:await decrypt(current.envelope,key)};
}
// Only fields the invitation may edit, plus name. Attendance changes do not invalidate it.
export async function fingerprint(env,p){
 const secret=env.TATAME_VAULT_KEY;if(typeof secret!=="string"||secret.length<43)throw Error("Missing vault key");
 const encoder=new TextEncoder(),key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return b64(await crypto.subtle.sign("HMAC",key,encoder.encode("tatame-enrollment-profile-v1|"+JSON.stringify([p.name||"",digits(p.cpf),p.photo||"",p.face||null]))));
}
const tokenHash=token=>digest("tatame-enrollment-v1|"+token);
const validToken=t=>typeof t==="string"&&/^[A-Za-z0-9_-]{43}$/.test(t);
const expired=()=>bad("Convite inválido, vencido ou já utilizado. Peça um novo link ao professor.",410);
async function invitation(env,hash){
 return env.DB.prepare("SELECT student_id,profile_hash FROM enrollment_invites WHERE token_hash=? AND consumed_at IS NULL AND expires_at>unixepoch()").bind(hash).first();
}
export async function list({request,env}){
 const err=await admin(request,env);if(err)return err;
 const current=await currentBase(env);if(current.error)return current.error;
 const statuses=await env.DB.prepare("SELECT student_id,expires_at,consumed_at FROM enrollment_invites").all();
 const lookup=new Map(statuses.results.map(r=>[r.student_id,r]));
 return response({students:current.data.people.map(p=>{const r=lookup.get(p.id);return {id:p.id,name:p.name,hasCPF:!!digits(p.cpf),hasPhoto:!!p.photo,hasFace:validDescriptor(p.face),status:r?(r.consumed_at?"used":r.expires_at>Date.now()/1000?"active":"expired"):"none",expiresAt:r?.expires_at||null};})});
}
export async function create({request,env}){
 const err=await admin(request,env);if(err)return err;
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const input=await body(request);if(typeof input?.id!=="string"||input.id.length>128)return bad("Aluno inválido.");
 const current=await currentBase(env);if(current.error)return current.error;
 const p=current.data.people.find(p=>p.id===input.id);if(!p)return bad("Aluno não encontrado.",404);
 const token=b64(random(32)),hash=await tokenHash(token),expiresAt=Math.floor(Date.now()/1000)+TTL;
 await env.DB.prepare("INSERT INTO enrollment_invites(student_id,token_hash,profile_hash,expires_at,consumed_at) VALUES(?,?,?,?,NULL) ON CONFLICT(student_id) DO UPDATE SET token_hash=excluded.token_hash,profile_hash=excluded.profile_hash,expires_at=excluded.expires_at,consumed_at=NULL").bind(p.id,hash,await fingerprint(env,p),expiresAt).run();
 await recordAudit(env,auth.user.username,"convite_criado",p.id);
 return response({token,expiresAt});
}
export async function revoke({request,env}){
 const err=await admin(request,env);if(err)return err;
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const input=await body(request);if(typeof input?.id!=="string"||input.id.length>128)return bad("Aluno inválido.");
 await env.DB.prepare("UPDATE enrollment_invites SET expires_at=0 WHERE student_id=? AND consumed_at IS NULL").bind(input.id).run();
 await recordAudit(env,auth.user.username,"convite_cancelado",input.id);
 return response({ok:true});
}
async function publicInput(request,env,limit){
 if(!origin(request))return {error:bad("Origem não autorizada.",403)};
 if(!await throttle(request,env,"enrollment-public",120))return {error:bad("Muitas tentativas. Aguarde alguns minutos.",429)};
 const input=await body(request,limit);
 if(!validToken(input?.token))return {error:expired()};
 const hash=await tokenHash(input.token);
 if(!await throttle(request,env,"enrollment-"+hash,20))return {error:bad("Muitas tentativas. Aguarde alguns minutos.",429)};
 return {input,hash};
}
export async function open({request,env}){
 const access=await publicInput(request,env,4096);if(access.error)return access.error;
 const invite=await invitation(env,access.hash);if(!invite)return expired();
 const current=await currentBase(env);if(current.error)return current.error;
 const p=current.data.people.find(p=>p.id===invite.student_id);
 if(!p||await fingerprint(env,p)!==invite.profile_hash)return expired();
 return response({name:p.name}); // Never expose CPF, photo, identifiers or biometrics.
}
export async function submit({request,env}){
 const access=await publicInput(request,env,80000);if(access.error)return access.error;
 const {input,hash}=access;
 if(Object.keys(input).some(k=>!["token","cpf","photo","face","consent","privacy"].includes(k)))return bad("Campos não autorizados.");
 if(typeof input.cpf!=="string"||input.cpf.length>14||!validCPF(digits(input.cpf)))return bad("Informe um CPF válido.");
 const cpf=digits(input.cpf);
 if(input.privacy!==true||!validPhoto(input.photo))return bad("Confirme a autorização e envie uma foto válida.");
 const facial=input.face!==undefined;
 if(facial&&(input.consent!==true||!validDescriptor(input.face)))return bad("Confirme a autorização facial e capture novamente.");
 for(let attempt=0;attempt<4;attempt++){
  const invite=await invitation(env,hash);if(!invite)return expired();
  const current=await currentBase(env);if(current.error)return current.error;
  const index=current.data.people.findIndex(p=>p.id===invite.student_id),p=current.data.people[index];
  if(!p||await fingerprint(env,p)!==invite.profile_hash)return expired();
  if(digits(p.cpf)&&digits(p.cpf)!==cpf)return bad("O CPF não corresponde ao cadastro. Fale com o professor.",409);
  if(current.data.people.some(q=>q.id!==p.id&&digits(q.cpf)===cpf))return bad("Não foi possível validar o CPF. Fale com o professor.",409);
  if(facial&&current.data.people.some(q=>q.id!==p.id&&validDescriptor(q.face)&&faceDistance(q.face,input.face)<.45))return bad("Não foi possível validar a facial. Fale com o professor.",409);
  if(facial&&validDescriptor(p.face)&&faceDistance(p.face,input.face)>.6)return bad("A facial não corresponde ao cadastro existente. Fale com o professor.",409);
  const next={...p,cpf,photo:input.photo};
  if(facial){next.face=input.face;next.faceConsentAt=new Date().toISOString();}
  current.data.people[index]=next;
  const result=await writeSnapshot(env,await encrypt(current.data,current.key,current.envelope.salt),current.revision,{studentId:p.id,tokenHash:hash},[auditEntry("Aluno via convite","cadastro_por_convite",p.id,facial?"CPF, foto e facial":"CPF e foto")]);
  if(result.status===409)continue;
  if(!result.ok)return result;
  return response({ok:true});
 }
 return bad("Base ocupada. Tente novamente.",409);
}
