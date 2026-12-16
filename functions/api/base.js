import {bad,body,originOK,response,requireTeacher} from "../_lib/auth.js";
const KEY="evolution-team/central-encrypted-v1.json",MAX=12*1024*1024;
export async function onRequest({request,env}){
 const auth=await requireTeacher(request,env);if(auth.error)return auth.error;
 if(!env.BUCKET)return bad("Armazenamento central indisponível. Configure o bucket R2 BUCKET.",503);
 if(request.method==="GET"){
  const object=await env.BUCKET.get(KEY);
  return response(object?{revision:object.etag,envelope:await object.text()}:{revision:null,envelope:null});
 }
 if(request.method!=="PUT")return bad("Método não permitido.",405);
 if(!originOK(request)||request.headers.get("X-Tatame-Request")!=="central-v1")return bad("Origem da solicitação não autorizada.",403);
 const current=request.headers.get("X-Tatame-Revision");
 if(current!=="new"&&!/^[0-9a-f]{32}$/i.test(current||""))return bad("Versão inválida.",400);
 const text=await request.text();if(text.length>MAX)return bad("A base excedeu o limite de 12 MB.",413);
 const o=bodyText(text);
 if(!o||!Array.isArray(o.salt)||o.salt.length!==16||!Array.isArray(o.iv)||o.iv.length!==12||!o.salt.concat(o.iv).every(n=>Number.isInteger(n)&&n>=0&&n<=255)||typeof o.data!=="string"||!o.data.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(o.data))return bad("O armazenamento só aceita uma base criptografada.",400);
 const onlyIf=current==="new"?{onlyIf:new Headers({"If-None-Match":"*"})}:{onlyIf:{etagMatches:current}};
 const object=await env.BUCKET.put(KEY,text,{...onlyIf,httpMetadata:{contentType:"application/json"}});
 if(!object)return bad("Outro dispositivo atualizou a base. Sincronize e tente novamente.",409);
 return response({revision:object.etag});
}
function bodyText(text){try{return JSON.parse(text)}catch{return null}}
