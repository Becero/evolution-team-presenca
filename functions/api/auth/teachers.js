import {bad,body,createTeacher,originOK,response,requireTeacher} from "../../_lib/auth.js";
import {recordAudit} from "../../_lib/audit.js";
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
 if(typeof password!=="string"||password.length<8||password.length>256)return bad("A senha deve ter pelo menos 8 caracteres.");
 const role=input?.role==="admin"?"admin":"teacher";
 if(["12345678","password","admin123","admin1234","123456789"].includes(password.toLowerCase()))return bad("Escolha uma senha menos previsível.");
 try{const teacher=await createTeacher(env,{username:login,displayName,password,role});await recordAudit(env,auth.user.username,"usuario_criado",teacher.username,role);return response({teacher},201)}
 catch{return bad("Usuário já cadastrado ou dados inválidos.",409)}
}
