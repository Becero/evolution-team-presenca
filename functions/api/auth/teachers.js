import {bad,body,createTeacher,originOK,response,requireTeacher} from "../../_lib/auth.js";
export async function onRequestGet({request,env}){
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const result=await env.DB.prepare("SELECT id,username,display_name,role,active,created_at FROM teachers ORDER BY created_at").all();
 return response({teachers:result.results||[]});
}
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const input=await body(request),login=String(input?.username||"").trim().toLowerCase(),password=input?.password,displayName=String(input?.displayName||login).trim();
 if(!/^[a-z0-9._-]{3,40}$/.test(login))return bad("Usuário inválido.");
 if(typeof password!=="string"||password.length<12||password.length>256)return bad("A senha deve ter pelo menos 12 caracteres.");
 try{return response({teacher:await createTeacher(env,{username:login,displayName,password,role:"teacher"})},201)}
 catch{return bad("Usuário já cadastrado ou dados inválidos.",409)}
}
