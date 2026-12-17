import {bad,body,originOK,response,requireTeacher} from "../_lib/auth.js";
import {recordAudit,clientAudit} from "../_lib/audit.js";
export async function event({request,env}){
 if(!originOK(request)||request.headers.get("X-Tatame-Audit")!=="1")return bad("Origem não autorizada.",403);
 const auth=await requireTeacher(request,env);if(auth.error)return auth.error;
 const item=clientAudit(await body(request));if(!item)return bad("Evento inválido.");
 await recordAudit(env,auth.user.username,item.action,"",item.detail);
 return response({ok:true});
}
export async function list({request,env}){
 if(!originOK(request)||request.headers.get("X-Tatame-Audit")!=="1")return bad("Origem não autorizada.",403);
 const auth=await requireTeacher(request,env,"admin");if(auth.error)return auth.error;
 const input=await body(request)||{},before=Number(input.before||0),limit=100;
 if(!Number.isSafeInteger(before)||before<0)return bad("Página inválida.");
 const result=await env.DB.prepare("SELECT id,occurred_at,actor,action,subject,detail FROM audit_log WHERE (?=0 OR id<?) ORDER BY id DESC LIMIT ?").bind(before,before,limit+1).all();
 const rows=result.results.slice(0,limit);
 return response({rows,next:result.results.length>limit?rows[rows.length-1].id:null});
}
