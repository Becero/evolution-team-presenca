import {throttle,bad,body,originOK,response,verifyPassword,protectPasswordHash,username,newSession,cookie} from "../../_lib/auth.js";
import {recordAudit} from "../../_lib/audit.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"teacher"))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 const input=await body(request),login=username(input?.username),password=input?.password;
 if(!login||typeof password!=="string"||password.length>256)return bad("Informe usuário e senha.");
 const row=await env.DB.prepare("SELECT id,username,display_name,password_salt,password_hash,role FROM teachers WHERE username=? AND active=1").bind(login).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash,env.TATAME_VAULT_KEY))return bad("Usuário ou senha inválidos.",401);
 if(row.password_hash.startsWith("v2$")){
  const protectedHash=await protectPasswordHash(row.password_hash,row.password_salt,env.TATAME_VAULT_KEY);
  const result=await env.DB.prepare("UPDATE teachers SET password_hash=? WHERE id=? AND password_hash=? AND active=1").bind(protectedHash,row.id,row.password_hash).run();
  if(result.meta.changes!==1)return bad("Acesso alterado. Tente novamente.",409);
 }
 const token=await newSession(env,row.id);
 await recordAudit(env,row.username,input?.destination==="terminal"?"terminal_moderno_ativado":"login_professor");
 return response({ok:true,user:{username:row.username,displayName:row.display_name,role:row.role}},200,{"Set-Cookie":cookie(token)});
}
