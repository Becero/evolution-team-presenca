import {throttle,bad,body,originOK,response,verifyPassword,protectPasswordHash,username} from "../../_lib/auth.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"student"))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 const input=await body(request),login=username(input?.username),password=input?.password;
 if(!login||typeof password!=="string"||password.length>256)return bad("Informe usuário e senha.");
 const row=await env.DB.prepare("SELECT person_id,password_salt,password_hash FROM student_accounts WHERE username=? AND active=1").bind(login).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash,env.TATAME_VAULT_KEY))return bad("Usuário ou senha inválidos.",401);
 if(row.password_hash.startsWith("v2$")){
  const protectedHash=await protectPasswordHash(row.password_hash,row.password_salt,env.TATAME_VAULT_KEY);
  const result=await env.DB.prepare("UPDATE student_accounts SET password_hash=? WHERE person_id=? AND password_hash=? AND active=1").bind(protectedHash,row.person_id,row.password_hash).run();
  if(result.meta.changes!==1)return bad("Acesso alterado. Tente novamente.",409);
 }
 return response({ok:true,personId:row.person_id});
}
