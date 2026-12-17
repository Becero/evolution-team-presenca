import {bad,originOK,response,requireTeacher} from "../_lib/auth.js";
import {auditEntry,auditStatement,baseActions} from "../_lib/audit.js";
const MAX=12*1024*1024, CHUNK=1024*1024;
async function boundedText(request){
 const size=Number(request.headers.get("Content-Length")||0);
 if(size>MAX)return null;
 const reader=request.body?.getReader();if(!reader)return "";
 let total=0;const decoder=new TextDecoder("utf-8",{fatal:true}),chunks=[];
 try{
  while(true){const {value,done}=await reader.read();if(done)break;
   total+=value.byteLength;if(total>MAX){await reader.cancel();return null}
   chunks.push(decoder.decode(value,{stream:true}))
  }
  chunks.push(decoder.decode()); return chunks.join("");
 }catch{return ""}
}
function validEnvelope(text){
 try{
  const o=JSON.parse(text);
  return o&&Array.isArray(o.salt)&&o.salt.length===16&&Array.isArray(o.iv)&&o.iv.length===12
   &&o.salt.concat(o.iv).every(n=>Number.isInteger(n)&&n>=0&&n<=255)
   &&typeof o.data==="string"&&o.data.length>0&&/^[A-Za-z0-9+/]+={0,2}$/.test(o.data)
   &&Object.keys(o).every(k=>["salt","iv","data"].includes(k));
 }catch{return false}
}
export async function readSnapshot(env){
  // A single D1 batch reads the pointer and chunks from one transaction.
  const [head,parts]=await env.DB.batch([
   env.DB.prepare("SELECT revision FROM central_head WHERE id=1"),
   env.DB.prepare("SELECT revision,payload FROM central_parts ORDER BY part_no")
  ]);
  const revision=head.results[0]?.revision;
  if(revision==="new")return response({revision:null,envelope:null});
  if(!revision||!parts.results.length||parts.results.some(p=>p.revision!==revision))return bad("Base central inconsistente. Preserve o backup e contate o administrador.",503);
  return response({revision,envelope:parts.results.map(p=>p.payload).join("")});
}
export async function writeSnapshot(env,text,current,invite=null,events=[]){
 if(current!=="new"&&!/^[0-9a-f]{32}$/i.test(current||""))return bad("Versão inválida.",400);
 if(text===null||text.length>MAX)return bad("A base excedeu o limite de 12 MB.",413);
 if(!validEnvelope(text))return bad("O armazenamento só aceita uma base criptografada.",400);
 const revision=crypto.randomUUID().replace(/-/g,"");
 const statements=[
  invite?.groupSubmissionId?env.DB.prepare("UPDATE central_head SET revision=? WHERE id=1 AND revision=? AND EXISTS (SELECT 1 FROM group_enrollment_submissions WHERE id=? AND status='pending')").bind(revision,current,invite.groupSubmissionId):invite?env.DB.prepare("UPDATE central_head SET revision=? WHERE id=1 AND revision=? AND EXISTS (SELECT 1 FROM enrollment_invites WHERE student_id=? AND token_hash=? AND consumed_at IS NULL AND expires_at>unixepoch())").bind(revision,current,invite.studentId,invite.tokenHash):env.DB.prepare("UPDATE central_head SET revision=? WHERE id=1 AND revision=?").bind(revision,current),
  env.DB.prepare("DELETE FROM central_parts WHERE EXISTS (SELECT 1 FROM central_head WHERE id=1 AND revision=?)").bind(revision)
 ];
 for(let offset=0,index=0;offset<text.length;offset+=CHUNK,index++){
  statements.push(env.DB.prepare("INSERT INTO central_parts(part_no,revision,payload) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM central_head WHERE id=1 AND revision=?)").bind(index,revision,text.slice(offset,offset+CHUNK),revision))
 }
 if(invite?.groupSubmissionId)statements.push(env.DB.prepare("UPDATE group_enrollment_submissions SET status='approved',payload=NULL WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM central_head WHERE id=1 AND revision=?)").bind(invite.groupSubmissionId,revision));
 else if(invite)statements.push(env.DB.prepare("UPDATE enrollment_invites SET consumed_at=unixepoch() WHERE student_id=? AND token_hash=? AND EXISTS (SELECT 1 FROM central_head WHERE id=1 AND revision=?)").bind(invite.studentId,invite.tokenHash,revision));
 for(const event of events)statements.push(auditStatement(env,event,revision));
 // D1 batch is transactional: a failed condition performs no writes to the snapshot.
 const result=await env.DB.batch(statements);
 if(result[0].meta.changes!==1)return bad("Outro dispositivo atualizou a base. Sincronize e tente novamente.",409);
 return response({revision});
}

export async function onRequest({request,env}){
 const auth=await requireTeacher(request,env);if(auth.error)return auth.error;
 if(request.method==="GET")return readSnapshot(env);
 if(request.method!=="PUT")return bad("Método não permitido.",405);
 if(!originOK(request)||request.headers.get("X-Tatame-Request")!=="central-v1")return bad("Origem da solicitação não autorizada.",403);
 const action=request.headers.get("X-Tatame-Action"),rawSubject=request.headers.get("X-Tatame-Subject")||"";
 const subject=["cadastro_criado","cadastro_editado","cadastro_excluido"].includes(action)&&/^[A-Za-z0-9_-]{1,128}$/.test(rawSubject)?rawSubject:"";
 return writeSnapshot(env,await boundedText(request),request.headers.get("X-Tatame-Revision"),null,[auditEntry(auth.user.username,baseActions.has(action)?action:"base_atualizada",subject)]);
}
