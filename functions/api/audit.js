import {bad,body,originOK,response,requireTeacher} from "../_lib/auth.js";
import {recordAudit,clientAudit} from "../_lib/audit.js";
import {currentBase} from "./enrollment.js";
const studentActions=new Set(["cadastro_criado","cadastro_editado","cadastro_excluido","cadastro_por_convite","cadastro_aprovado","cadastro_pendente","cadastro_rejeitado","convite_criado","convite_cancelado"]);
const studentActionSQL=[...studentActions].map(v=>"'"+v+"'").join(",");
function validDay(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const d=new Date(value+"T00:00:00Z");return !isNaN(d)&&d.toISOString().slice(0,10)===value;
}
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
 const fields=["actor","action","student","from","to"];
 if(fields.some(k=>input[k]!==undefined&&(typeof input[k]!=="string"||input[k].length>128)))return bad("Filtro inválido.");
 const {actor="",action="",student="",from="",to=""}=input;
 if(from&&!validDay(from)||to&&!validDay(to)||from&&to&&from>to)return bad("Período inválido.");
 // Resolve the names from the existing encrypted roster, never from a new plaintext table.
 let people=[],namesAvailable=false;
 try{const current=await currentBase(env);if(!current.error){people=current.data.people.map(p=>({id:String(p.id),name:String(p.name||"Aluno")}));namesAvailable=true;}}catch{/* audit remains available even if the key is unavailable */}
 const names=new Map(people.map(p=>[p.id,p.name]));
 const where=[],args=[];
 if(before){where.push("a.id<?");args.push(before);}
 if(actor){where.push("a.actor=?");args.push(actor);}
 if(action){where.push("a.action=?");args.push(action);}
 if(student){where.push("a.action IN ("+studentActionSQL+") AND COALESCE(g.student_id,a.subject)=?");args.push(student);}
 if(from){where.push("a.occurred_at>=?");args.push(Math.floor(Date.parse(from+"T00:00:00-03:00")/1000));}
 if(to){where.push("a.occurred_at<?");args.push(Math.floor(Date.parse(to+"T00:00:00-03:00")/1000)+86400);}
 // Older rejected submissions stored the submission ID rather than the student ID.
 const sql="SELECT a.id,a.occurred_at,a.actor,a.action,a.subject,a.detail,COALESCE(g.student_id,a.subject) AS resolved_subject FROM audit_log a LEFT JOIN group_enrollment_submissions g ON a.action='cadastro_rejeitado' AND g.id=a.subject"+(where.length?" WHERE "+where.join(" AND "):"")+" ORDER BY a.id DESC LIMIT ?";
 const [result,actors,actions]=await env.DB.batch([
  env.DB.prepare(sql).bind(...args,limit+1),
  env.DB.prepare("SELECT DISTINCT actor FROM audit_log ORDER BY actor COLLATE NOCASE"),
  env.DB.prepare("SELECT DISTINCT action FROM audit_log ORDER BY action")
 ]);
 const rows=result.results.slice(0,limit).map(({resolved_subject,...row})=>{
  const isStudent=studentActions.has(row.action);
  return {...row,studentName:isStudent?(resolved_subject?names.get(resolved_subject)||"Aluno não localizado":"Aluno não identificado"):"",target:isStudent?"":row.subject};
 });
 return response({rows,next:result.results.length>limit?rows[rows.length-1].id:null,filters:{actors:actors.results.map(x=>x.actor),actions:actions.results.map(x=>x.action),students:people.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"))},namesAvailable});
}
