import {bad,body,originOK,response,requireTeacher,throttle,b64,random,createPassword,verifyPassword,digest,clearCookie} from "../_lib/auth.js";
import {auditEntry,auditStatement} from "../_lib/audit.js";
import {sameOrigin,terminalTokenHash,terminalCookie} from "./legacy.js";
const enc=new TextEncoder();
async function lookup(env,password){
 if(typeof env.TATAME_VAULT_KEY!=="string"||env.TATAME_VAULT_KEY.length<43)throw Error("Missing vault key");
 const k=await crypto.subtle.importKey("raw",enc.encode(env.TATAME_VAULT_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return b64(await crypto.subtle.sign("HMAC",k,enc.encode("tatame-terminal-code-v1|"+password)));
}
function acceptable(value){
 return typeof value==="string"&&value.length>=8&&value.length<=128&&value.trim()===value&&!["12345678","123456789","1234567890","password","admin123","admin1234","00000000","11111111","abcdefgh"].includes(value.toLowerCase())&&!/^(.)\1+$/.test(value);
}
async function admin(request,env){
 if(!originOK(request)||request.headers.get("X-Tatame-Audit")!=="1")return {error:bad("Origem não autorizada.",403)};
 return requireTeacher(request,env,"admin");
}
export async function list({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const r=await env.DB.prepare("SELECT teacher_id FROM terminal_codes").all();
 return response({configured:r.results.map(x=>x.teacher_id)});
}
export async function configure({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const input=await body(request),id=input?.teacherId,password=input?.password;
 if(typeof id!=="string"||id.length>128||!acceptable(password))return bad("Escolha uma senha exclusiva para o terminal, com pelo menos 8 caracteres e não previsível.");
 const owner=await env.DB.prepare("SELECT id,username,password_salt,password_hash FROM teachers WHERE id=? AND active=1").bind(id).first();
 if(!owner)return bad("Professor não encontrado.",404);
 if(await verifyPassword(password,owner.password_salt,owner.password_hash,env.TATAME_VAULT_KEY))return bad("A senha do terminal deve ser diferente da senha administrativa.");
 const index=await lookup(env,password),other=await env.DB.prepare("SELECT teacher_id FROM terminal_codes WHERE lookup_hash=?").bind(index).first();
 if(other&&other.teacher_id!==id)return bad("Escolha outra senha exclusiva.",409);
 const creds=await createPassword(password,env.TATAME_VAULT_KEY),version=crypto.randomUUID();
 try{
  await env.DB.batch([
   env.DB.prepare("INSERT INTO terminal_codes(teacher_id,lookup_hash,password_salt,password_hash,version) VALUES(?,?,?,?,?) ON CONFLICT(teacher_id) DO UPDATE SET lookup_hash=excluded.lookup_hash,password_salt=excluded.password_salt,password_hash=excluded.password_hash,version=excluded.version").bind(id,index,creds.salt,creds.hash,version),
   env.DB.prepare("DELETE FROM terminal_code_sessions WHERE teacher_id=?").bind(id),
   auditStatement(env,auditEntry(auth.user.username,"senha_terminal_configurada",owner.username))
  ]);
 }catch{return bad("Não foi possível configurar a senha. Escolha outra ou tente novamente.",409)}
 return response({ok:true});
}
export async function revoke({request,env}){
 const auth=await admin(request,env);if(auth.error)return auth.error;
 const input=await body(request),id=input?.teacherId;
 if(typeof id!=="string"||id.length>128)return bad("Professor inválido.");
 const owner=await env.DB.prepare("SELECT username FROM teachers WHERE id=?").bind(id).first();
 if(!owner)return bad("Professor não encontrado.",404);
 await env.DB.batch([
  env.DB.prepare("DELETE FROM terminal_codes WHERE teacher_id=?").bind(id),
  env.DB.prepare("DELETE FROM terminal_code_sessions WHERE teacher_id=?").bind(id),
  auditStatement(env,auditEntry(auth.user.username,"senha_terminal_revogada",owner.username))
 ]);
 return response({ok:true});
}
export async function activate({request,env}){
 if(!sameOrigin(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"terminal-password",8))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 const input=await body(request),password=input?.password;
 if(!acceptable(password))return bad("Senha do terminal inválida.",401);
 const row=await env.DB.prepare("SELECT c.teacher_id,c.password_salt,c.password_hash,c.version,t.username FROM terminal_codes c JOIN teachers t ON t.id=c.teacher_id WHERE c.lookup_hash=? AND t.active=1").bind(await lookup(env,password)).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash,env.TATAME_VAULT_KEY))return bad("Senha do terminal inválida.",401);
 const prepared=await env.DB.prepare("SELECT id FROM legacy_terminal_key WHERE id=1").first();
 if(!prepared)return bad("Professor: ative o terminal antigo em Importação e exportação primeiro.",409);
 const token=b64(random(32)),hash=await terminalTokenHash(token),action=input?.device==="modern"?"terminal_moderno_ativado":"terminal_antigo_ativado";
 const result=await env.DB.batch([
  env.DB.prepare("DELETE FROM terminal_code_sessions WHERE expires_at<=unixepoch()"),
  env.DB.prepare("INSERT INTO terminal_code_sessions(token_hash,teacher_id,code_version,expires_at) SELECT ?,teacher_id,version,unixepoch()+28800 FROM terminal_codes WHERE teacher_id=? AND version=?").bind(hash,row.teacher_id,row.version),
  env.DB.prepare("INSERT INTO audit_log(actor,action,detail) SELECT ?,?,'Senha do terminal' WHERE EXISTS (SELECT 1 FROM terminal_code_sessions WHERE token_hash=?)").bind(row.username,action,hash)
 ]);
 if(result[1].meta.changes!==1)return bad("Senha alterada. Tente novamente.",409);
 // The kiosk must not retain a modern administrative session on this browser.
 const existing=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)et_session=([A-Za-z0-9_-]{30,})/);
 if(existing)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(existing[1])).run();
 const headers=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
 headers.append("Set-Cookie",terminalCookie(token));headers.append("Set-Cookie",clearCookie());
 headers.append("Set-Cookie","et_legacy_admin=; Path=/api/legacy/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
 return new Response(JSON.stringify({ok:true}),{status:200,headers});
}
