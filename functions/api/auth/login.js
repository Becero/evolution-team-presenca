import {bad,body,originOK,response,verifyPassword,username,newSession,cookie} from "../../_lib/auth.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 const input=await body(request),login=username(input?.username),password=input?.password;
 if(!login||typeof password!=="string"||password.length>256)return bad("Informe usuário e senha.");
 const row=await env.DB.prepare("SELECT id,username,display_name,password_salt,password_hash,role FROM teachers WHERE username=? AND active=1").bind(login).first();
 if(!row||!await verifyPassword(password,row.password_salt,row.password_hash))return bad("Usuário ou senha inválidos.",401);
 const token=await newSession(env,row.id);
 return response({ok:true,user:{username:row.username,displayName:row.display_name,role:row.role}},200,{"Set-Cookie":cookie(token)});
}
