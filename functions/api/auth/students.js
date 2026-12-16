import {bad,body,originOK,response,requireTeacher,createPassword,username} from "../../_lib/auth.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 const auth=await requireTeacher(request,env);if(auth.error)return auth.error;
 const input=await body(request),personId=String(input?.personId||""),login=username(input?.username),password=input?.password;
 if(!/^[A-Za-z0-9_-]{8,100}$/.test(personId))return bad("Identificador de aluno inválido.");
 if(!/^[a-z0-9._-]{3,40}$/.test(login))return bad("Usuário inválido.");
 if(typeof password!=="string"||password.length<8||password.length>256)return bad("A senha do aluno deve ter pelo menos 8 caracteres.");
 const creds=await createPassword(password,env.TATAME_VAULT_KEY),id=crypto.randomUUID();
 try{
  await env.DB.prepare("INSERT INTO student_accounts (id,person_id,username,password_salt,password_hash,active,created_at) VALUES (?,?,?,?,?,1,unixepoch()) ON CONFLICT(person_id) DO UPDATE SET username=excluded.username,password_salt=excluded.password_salt,password_hash=excluded.password_hash,active=1")
   .bind(id,personId,login,creds.salt,creds.hash).run();
  return response({ok:true,username:login},201);
 }catch{return bad("Este usuário já está em uso por outro aluno.",409)}
}
