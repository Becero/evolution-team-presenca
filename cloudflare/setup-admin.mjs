import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createPassword, username } from '../functions/_lib/auth.js';

const quote = s => "'" + String(s).replaceAll("'", "''") + "'";
export async function initialAdminSQL(login, name, password, id=randomUUID()) {
 login=username(login); name=String(name||login).trim().slice(0,100);
 if(!/^[a-z0-9._-]{3,40}$/.test(login))throw Error('Usuário inválido: use de 3 a 40 letras, números, ponto, hífen ou sublinhado.');
 if(typeof password!=='string'||password.length<8||password.length>256)throw Error('Senha deve ter entre 8 e 256 caracteres.');
 const {salt,hash}=await createPassword(password);
 return 'INSERT INTO teachers (id,username,display_name,password_salt,password_hash,role,active,created_at) SELECT '+[id,login,name,salt,hash,'admin'].map(quote).join(',')+',1,unixepoch() WHERE NOT EXISTS (SELECT 1 FROM teachers);';
}
const bin=resolve('node_modules/wrangler/bin/wrangler.js');
function wrangler(args,input){
 const r=spawnSync(process.execPath,[bin,...args],{encoding:'utf8',input,maxBuffer:4*1024*1024,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 if(r.status!==0)throw Error('Falhou: wrangler '+args.slice(0,2).join(' ')+'. Verifique o login e o banco vinculado.');
 return r.stdout;
}
export function parseWranglerJSON(output){
 const cleaned=String(output).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'');
 try{return JSON.parse(cleaned)}catch{}
 const lines=cleaned.split(/\r?\n/);
 for(let i=0;i<lines.length;i++){
  if(!lines[i].trimStart().startsWith('['))continue;
  for(let j=i;j<lines.length;j++){
   if(!lines[j].trimEnd().endsWith(']'))continue;
   try{const value=JSON.parse(lines.slice(i,j+1).join('\n'));if(Array.isArray(value))return value}catch{}
  }
 }
 throw Error('Wrangler não retornou uma resposta JSON válida. Verifique a conexão e tente novamente.');
}
async function prompt(question,hidden=false){
 const mute=new Writable({write(_chunk,_enc,cb){cb()}});
 const rl=createInterface({input:process.stdin,output:hidden?mute:process.stdout,terminal:!!process.stdin.isTTY});
 try{
  if(hidden)process.stdout.write(question);
  const answer=await rl.question(hidden?'':question);
  if(hidden)process.stdout.write('\n');
  return answer;
 }finally{rl.close()}
}
function getCount(){
 const result=parseWranglerJSON(wrangler(['d1','execute','DB','--remote','--command','SELECT COUNT(*) AS total FROM teachers','--json']));
 const n=Number(result[0]?.results?.[0]?.total);
 if(!Number.isSafeInteger(n)||n<0)throw Error('Não foi possível conferir a tabela de professores.');
 return n;
}
export async function resetAdminSQL(id,password){
 if(typeof password!=='string'||password.length<8||password.length>256)throw Error('Senha deve ter entre 8 e 256 caracteres.');
 const {salt,hash}=await createPassword(password);
 const sql="UPDATE teachers SET password_salt="+quote(salt)+",password_hash="+quote(hash)+" WHERE id="+quote(id)+" AND role='admin' AND active=1;\nDELETE FROM sessions WHERE teacher_id="+quote(id)+";";
 return {sql,salt};
}
async function resetAdmin(){
 const login=username(await prompt('Usuário do administrador existente: '));
 if(!/^[a-z0-9._-]{3,40}$/.test(login))throw Error('Usuário inválido.');
 const result=parseWranglerJSON(wrangler(['d1','execute','DB','--remote','--command',"SELECT id FROM teachers WHERE username="+quote(login)+" AND role='admin' AND active=1",'--json']));
 const id=result[0]?.results?.[0]?.id;
 if(!id)throw Error('Administrador não localizado. Nenhum dado foi alterado.');
 const password=await prompt('Nova senha (mínimo 8 caracteres): ',true);
 const confirmation=await prompt('Confirme a nova senha: ',true);
 if(password!==confirmation)throw Error('As senhas não coincidem. Nada foi alterado.');
 if(password==='12345678')throw Error('Escolha outra senha: essa sequência é previsível e não é segura.');
 const {sql,salt}=await resetAdminSQL(id,password);
 const dir=await mkdtemp(join(tmpdir(),'tatame-reset-'));const file=join(dir,'reset.sql');
 try{
  await writeFile(file,sql,{mode:0o600});
  wrangler(['d1','execute','DB','--remote','--file',file,'--yes','--json']);
  const check=parseWranglerJSON(wrangler(['d1','execute','DB','--remote','--command','SELECT COUNT(*) AS total FROM teachers WHERE id='+quote(id)+' AND password_salt='+quote(salt),'--json']));
  if(Number(check[0]?.results?.[0]?.total)!==1)throw Error('Não foi possível confirmar a redefinição.');
  console.log('Senha atualizada. Sessões antigas encerradas. Nenhum aluno ou presença foi alterado.');
 }finally{await rm(dir,{recursive:true,force:true})}
}
async function main(){
 if(!process.stdin.isTTY)throw Error('Execute em um terminal interativo.');
 const count=getCount();
 if(process.argv.includes("--reset-password")){if(count===0)throw Error("Não há administrador cadastrado.");await resetAdmin()}
 else if(count===0){
  const login=await prompt('Usuário do administrador: ');
  const name=await prompt('Nome do administrador: ');
  const password=await prompt('Senha (mínimo 8 caracteres): ',true);
  const confirmation=await prompt('Confirme a senha: ',true);
  if(password!==confirmation)throw Error('As senhas não coincidem. Nada foi alterado.');
  const id=randomUUID(),sql=await initialAdminSQL(login,name,password,id);
  const dir=await mkdtemp(join(tmpdir(),'tatame-admin-'));const file=join(dir,'admin.sql');
  try{
   await writeFile(file,sql,{mode:0o600});
   wrangler(['d1','execute','DB','--remote','--file',file,'--yes','--json']);
   const check=parseWranglerJSON(wrangler(['d1','execute','DB','--remote','--command','SELECT COUNT(*) AS total FROM teachers WHERE id='+quote(id)+' AND role=\'admin\'','--json']));
   if(Number(check[0]?.results?.[0]?.total)!==1)throw Error('O administrador não foi criado. Talvez já exista uma conta.');
   console.log('Administrador criado com sucesso.');
  }finally{await rm(dir,{recursive:true,force:true})}
 }else console.log('Já existe uma conta. Nenhum usuário ou senha foi alterado.');
 const secrets=parseWranglerJSON(wrangler(['secret','list','--format','json']));
 if(!Array.isArray(secrets))throw Error('Não foi possível verificar a chave de criptografia.');
 if(!secrets.some(s=>s.name==='TATAME_VAULT_KEY')){
  wrangler(['secret','put','TATAME_VAULT_KEY'],randomBytes(32).toString('base64url')+'\n');
  console.log('Proteção da base configurada automaticamente.');
 }else console.log('Proteção existente preservada.');
 console.log('Pronto. Execute npm run build e npx wrangler deploy. Entre usando seu usuário e senha.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 main().catch(e=>{console.error(e.message);process.exitCode=1});
}
