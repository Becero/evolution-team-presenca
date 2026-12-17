import {bad,body,response,requireTeacher,originOK,throttle,digest,b64,random} from "../_lib/auth.js";
import {decrypt,encrypt,validDescriptor,faceDistance} from "./legacy.js";
import {currentBase,fingerprint,digits,validCPF,validPhoto} from "./enrollment.js";
import {writeSnapshot} from "./base.js";
import {auditEntry,auditStatement} from "../_lib/audit.js";
const enc=new TextEncoder(),TTL=7*86400;
const tokenHash=t=>digest("tatame-enrollment-group-v1|"+t);
function secret(env){if(typeof env.TATAME_VAULT_KEY!=="string"||env.TATAME_VAULT_KEY.length<43)throw Error("Missing vault key");return env.TATAME_VAULT_KEY;}
async function selectionKey(env){return crypto.subtle.importKey("raw",enc.encode(secret(env)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);}
async function selection(key,hash,id){return b64(await crypto.subtle.sign("HMAC",key,enc.encode("tatame-group-student-v1|"+hash+"|"+id)));}
async function pendingKey(env){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("tatame-group-pending-v1|"+secret(env))),"AES-GCM",false,["encrypt","decrypt"]);}
function origin(request){return originOK(request)&&request.headers.get("X-Tatame-Enrollment")==="1";}
async function admin(request,env){if(!origin(request))return {error:bad("Origem não autorizada.",403)};return requireTeacher(request,env,"admin");}
async function groupAccess(request,env,limit){
 if(!origin(request))return {error:bad("Origem não autorizada.",403)};
 if(!await throttle(request,env,"group-enrollment",160))return {error:bad("Muitas tentativas. Aguarde alguns minutos.",429)};
 const input=await body(request,limit);
 if(typeof input?.token!=="string"||!/^g_[A-Za-z0-9_-]{43}$/.test(input.token))return {error:bad("Link inválido ou vencido. Peça outro ao professor.",410)};
 const hash=await tokenHash(input.token);
 const row=await env.DB.prepare("SELECT id FROM group_enrollment_link WHERE id=1 AND token_hash=? AND expires_at>unixepoch()").bind(hash).first();
 return row?{input,hash}:{error:bad("Link inválido ou vencido. Peça outro ao professor.",410)};
}
export async function create({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const current=await currentBase(env);if(current.error)return current.error;
 const token="g_"+b64(random(32)),hash=await tokenHash(token),expiresAt=Math.floor(Date.now()/1000)+TTL;
 await env.DB.batch([
  env.DB.prepare("INSERT INTO group_enrollment_link(id,token_hash,expires_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at").bind(hash,expiresAt),
  auditStatement(env,auditEntry(auth.user.username,"link_grupo_criado"))
 ]);
 return response({token,expiresAt});
}
export async function revoke({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 await env.DB.batch([env.DB.prepare("UPDATE group_enrollment_link SET expires_at=0 WHERE id=1"),auditStatement(env,auditEntry(auth.user.username,"link_grupo_cancelado"))]);
 return response({ok:true});
}
export async function open({request,env}){
 const access=await groupAccess(request,env,4096);if(access.error)return access.error;
 const current=await currentBase(env);if(current.error)return current.error;
 const key=await selectionKey(env);
 const students=await Promise.all(current.data.people.map(async p=>({name:String(p.name||"Aluno"),selection:await selection(key,access.hash,p.id)})));
 return response({students:students.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"))});
}
export async function submit({request,env}){
 const access=await groupAccess(request,env,80000);if(access.error)return access.error;
 const {input,hash}=access;
 if(Object.keys(input).some(k=>!["token","selection","cpf","photo","face","consent","privacy"].includes(k)))return bad("Campos não autorizados.");
 if(typeof input.selection!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(input.selection))return bad("Selecione seu nome.");
 if(typeof input.cpf!=="string"||input.cpf.length>14||!validCPF(digits(input.cpf)))return bad("Informe um CPF válido.");
 if(input.privacy!==true||!validPhoto(input.photo))return bad("Confirme a autorização e envie uma foto válida.");
 const facial=input.face!==undefined;
 if(facial&&(input.consent!==true||!validDescriptor(input.face)))return bad("Confirme a autorização facial e capture novamente.");
 const current=await currentBase(env);if(current.error)return current.error;
 const key=await selectionKey(env);
 const matches=await Promise.all(current.data.people.map(async p=>[p,await selection(key,hash,p.id)]));
 const p=matches.find(([,s])=>s===input.selection)?.[0];if(!p)return bad("Nome inválido. Abra o formulário novamente.",409);
 const details={cpf:digits(input.cpf),photo:input.photo,privacy:true,...(facial?{face:input.face,consent:true}:{}),receivedAt:new Date().toISOString()};
 const encrypted=await encrypt({people:[details],logs:[]},await pendingKey(env),Array.from(random(16))),id=crypto.randomUUID();
 const result=await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO group_enrollment_submissions(id,student_id,profile_hash,group_hash,status,payload) SELECT ?,?,?,?,'pending',? WHERE EXISTS (SELECT 1 FROM group_enrollment_link WHERE id=1 AND token_hash=? AND expires_at>unixepoch()) AND NOT EXISTS (SELECT 1 FROM group_enrollment_submissions WHERE student_id=? AND group_hash=? AND status='approved')").bind(id,p.id,await fingerprint(env,p),hash,encrypted,hash,p.id,hash),
  env.DB.prepare("INSERT INTO audit_log(actor,action,subject) SELECT 'Aluno via link coletivo','cadastro_pendente',? WHERE EXISTS (SELECT 1 FROM group_enrollment_submissions WHERE id=?)").bind(p.id,id)
 ]);
 if(result[0].meta.changes!==1)return bad("Já existe um envio para esse nome ou o link venceu. Fale com o professor.",409);
 return response({ok:true,pending:true});
}
export async function list({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const current=await currentBase(env);if(current.error)return current.error;
 const r=await env.DB.prepare("SELECT id,student_id,profile_hash,received_at,payload FROM group_enrollment_submissions WHERE status='pending' ORDER BY received_at,id LIMIT 20").all();
 const link=await env.DB.prepare("SELECT expires_at FROM group_enrollment_link WHERE id=1").first(),key=await pendingKey(env),people=new Map(current.data.people.map(p=>[p.id,p]));
 const pending=[];
 for(const item of r.results){const p=people.get(item.student_id),details=(await decrypt(JSON.parse(item.payload),key)).people[0];
  pending.push({id:item.id,name:p?.name||"Aluno removido",receivedAt:item.received_at,cpf:details.cpf,photo:details.photo,hasFace:validDescriptor(details.face),cpfChanged:!!digits(p?.cpf)&&digits(p.cpf)!==details.cpf,profileChanged:!p||await fingerprint(env,p)!==item.profile_hash});
 }
 return response({active:!!link&&link.expires_at>Date.now()/1000,expiresAt:link?.expires_at||null,pending});
}
export async function review({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const input=await body(request);if(typeof input?.id!=="string"||input.id.length>128||!["approve","reject"].includes(input.action))return bad("Revisão inválida.");
 if(input.action==="reject"){
  const res=await env.DB.batch([
   env.DB.prepare("INSERT INTO audit_log(actor,action,subject) SELECT ?,'cadastro_rejeitado',student_id FROM group_enrollment_submissions WHERE id=? AND status='pending'").bind(auth.user.username,input.id),
   env.DB.prepare("UPDATE group_enrollment_submissions SET status='rejected',payload=NULL WHERE id=? AND status='pending'").bind(input.id)
  ]);
  if(res[1].meta.changes!==1)return bad("Envio já revisado.",409);
  return response({ok:true});
 }
 for(let attempt=0;attempt<4;attempt++){
  const row=await env.DB.prepare("SELECT * FROM group_enrollment_submissions WHERE id=? AND status='pending'").bind(input.id).first();
  if(!row)return bad("Envio já revisado.",409);
  const current=await currentBase(env);if(current.error)return current.error;
  const i=current.data.people.findIndex(p=>p.id===row.student_id),p=current.data.people[i];
  if(!p||await fingerprint(env,p)!==row.profile_hash)return bad("Cadastro alterado desde o envio. Rejeite e solicite nova atualização.",409);
  const details=(await decrypt(JSON.parse(row.payload),await pendingKey(env))).people[0];
  if(!validCPF(details.cpf)||!validPhoto(details.photo))return bad("Envio inválido.",409);
  if(current.data.people.some(x=>x.id!==p.id&&digits(x.cpf)===details.cpf))return bad("CPF já utilizado em outro cadastro. Confira e rejeite este envio.",409);
  if(validDescriptor(details.face)&&current.data.people.some(x=>x.id!==p.id&&validDescriptor(x.face)&&faceDistance(x.face,details.face)<.45))return bad("Facial semelhante à de outro aluno. Confira e rejeite este envio.",409);
  const next={...p,cpf:details.cpf,photo:details.photo};
  if(validDescriptor(details.face)&&details.consent===true){next.face=details.face;next.faceConsentAt=details.receivedAt;}
  current.data.people[i]=next;
  const written=await writeSnapshot(env,await encrypt(current.data,current.key,current.envelope.salt),current.revision,{groupSubmissionId:row.id},[auditEntry(auth.user.username,"cadastro_aprovado",p.id)]);
  if(written.status===409)continue;if(!written.ok)return written;return response({ok:true});
 }
 return bad("Base ocupada. Tente novamente.",409);
}
