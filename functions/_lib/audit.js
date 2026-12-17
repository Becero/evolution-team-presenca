export function auditEntry(actor,action,subject="",detail=""){
 return {actor:String(actor||"sistema").slice(0,80),action:String(action).slice(0,64),subject:String(subject||"").slice(0,128),detail:String(detail||"").slice(0,80)};
}
// Optional revision condition makes a mutation and its audit entry atomic.
export function auditStatement(env,event,revision=null){
 const args=[event.actor,event.action,event.subject,event.detail];
 return revision?env.DB.prepare("INSERT INTO audit_log(actor,action,subject,detail) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM central_head WHERE id=1 AND revision=?)").bind(...args,revision):env.DB.prepare("INSERT INTO audit_log(actor,action,subject,detail) VALUES(?,?,?,?)").bind(...args);
}
export async function recordAudit(env,actor,action,subject="",detail=""){
 return auditStatement(env,auditEntry(actor,action,subject,detail)).run();
}
export const clientActions=new Set(["relatorio_consultado","relatorio_exportado","terminal_moderno_ativado","offline_ativado","offline_desativado","backup_exportado"]);
export function clientAudit(input){
 if(!input||!clientActions.has(input.action))return null;
 const report=input.action.startsWith("relatorio_");
 if(report&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.detail||""))return null;
 return {action:input.action,detail:report?input.detail:""};
}
export const baseActions=new Set(["cadastro_criado","cadastro_editado","cadastro_excluido","cadastros_atualizados","presencas_atualizadas","base_inicializada"]);
