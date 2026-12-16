import {throttle,bad,body,createTeacher,originOK,response,newSession,cookie} from "../../_lib/auth.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 if(!await throttle(request,env,"bootstrap"))return bad("Muitas tentativas. Aguarde 15 minutos.",429);
 if(!env.BOOTSTRAP_TOKEN)return bad("Configure BOOTSTRAP_TOKEN como secret no Cloudflare antes da instalação.",503);
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM teachers").first();
 if(count?.total)return bad("A instalação inicial já foi concluída.",409);
 const input=await body(request);
 if(!input||input.bootstrapToken!==env.BOOTSTRAP_TOKEN)return bad("Token inicial inválido.",403);
 const login=String(input.username||"").trim().toLowerCase(),password=input.password,displayName=String(input.displayName||login).trim();
 if(!/^[a-z0-9._-]{3,40}$/.test(login))return bad("O usuário deve ter de 3 a 40 caracteres: letras, números, ponto, hífen ou sublinhado.");
 if(typeof password!=="string"||password.length<12||password.length>256)return bad("A senha deve ter pelo menos 12 caracteres.");
 try{
  const user=await createTeacher(env,{username:login,displayName,password,role:"admin",initial:true});
  const token=await newSession(env,user.id);
  return response({ok:true,user:{username:user.username,displayName:user.display_name,role:user.role}},201,{"Set-Cookie":cookie(token)});
 }catch(e){return bad("Não foi possível criar o administrador inicial.",409)}
}
