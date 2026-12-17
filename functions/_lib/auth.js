const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:unb64(salt),iterations:100000,hash:"SHA-256"},key,256);
 return b64(bits);
}
function same(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
export function response(data,status=200,headers={}){return json(data,status,headers)}
export function bad(message,status=400){return json({error:message},status)}
export async function body(request,limit=16384){
 const r=request.body?.getReader();if(!r)return null;
 const chunks=[];let n=0;
 try{while(true){const {value,done}=await r.read();if(done)break;n+=value.byteLength;if(n>limit){await r.cancel();return null}chunks.push(value)}
 const bytes=new Uint8Array(n);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.byteLength}
 return JSON.parse(new TextDecoder().decode(bytes))}catch{return null}
}
export async function throttle(request,env,scope,limit=10){
 const windowNo=Math.floor(Date.now()/900000);
 const bucket=await digest(scope+"|"+(request.headers.get("CF-Connecting-IP")||"unknown"));
 const result=await env.DB.batch([
  env.DB.prepare("DELETE FROM auth_attempts WHERE window_no < ?").bind(windowNo-1),
  env.DB.prepare("INSERT INTO auth_attempts(scope,bucket,window_no,count) VALUES(?,?,?,1) ON CONFLICT(scope,bucket,window_no) DO UPDATE SET count=count+1 WHERE count<?").bind(scope,bucket,windowNo,limit+1),
  env.DB.prepare("SELECT count FROM auth_attempts WHERE scope=? AND bucket=? AND window_no=?").bind(scope,bucket,windowNo)
 ]);
 return (result[2].results[0]?.count||0)<=limit;
}
export function originOK(request){const origin=request.headers.get("Origin");return !!origin&&origin===new URL(request.url).origin}
// The hosted Workers runtime caps PBKDF2 at 100,000 iterations.
export async function protectPasswordHash(hash,salt,pepper){
 if(typeof pepper!=="string"||pepper.length<43)throw Error("Proteção de acesso não configurada.");
 if(!hash.startsWith("v2$"))throw Error("Formato de senha inválido.");
 const hmac=await crypto.subtle.importKey("raw",new TextEncoder().encode(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return "v2p$"+b64(await crypto.subtle.sign("HMAC",hmac,new TextEncoder().encode("tatame-auth-v2|"+salt+"|"+hash)));
}
export async function createPassword(password,pepper=null){
 if(typeof password!=="string"||password.length<8)throw new Error("A senha deve ter pelo menos 8 caracteres.");
 const salt=b64(random(16)),hash="v2$"+await passwordHash(password,salt);return {salt,hash:pepper?await protectPasswordHash(hash,salt,pepper):hash};
}
export async function verifyPassword(password,salt,expected,pepper=null){
 if(typeof password!=="string"||typeof salt!=="string"||typeof expected!=="string")return false;
 try{
  // Legacy unversioned 310k records must be reset from the authorized CLI.
  if(!expected.startsWith("v2$")&&!expected.startsWith("v2p$"))return false;
  let candidate="v2$"+await passwordHash(password,salt);
  if(expected.startsWith("v2p$"))candidate=await protectPasswordHash(candidate,salt,pepper);
  return same(candidate,expected)
 }catch{return false}
}
export function username(value){return typeof value==="string"?value.trim().toLowerCase():""}
export async function session(request,env){
 const cookie=request.headers.get("Cookie")||"",match=cookie.match(/(?:^|;\s*)et_session=([A-Za-z0-9_-]{30,})/);
 if(!match)return null;
 const tokenHash=await digest(match[1]);
 return await env.DB.prepare("SELECT s.teacher_id, t.username, t.display_name, t.role FROM sessions s JOIN teachers t ON t.id=s.teacher_id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND t.active=1").bind(tokenHash).first();
}
export async function requireTeacher(request,env,role=null){
 const user=await session(request,env);
 if(!user)return {error:bad("Sessão expirada. Entre novamente.",401)};
 if(role&&user.role!=="admin")return {error:bad("Apenas o administrador pode realizar esta operação.",403)};
 return {user};
}
export function cookie(token,maxAge=28800){return "et_session="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+maxAge}
export function clearCookie(){return "et_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"}
export async function newSession(env,teacherId){
 const token=b64(random(32)),tokenHash=await digest(token);
 await env.DB.prepare("INSERT INTO sessions (token_hash,teacher_id,expires_at) VALUES (?, ?, unixepoch()+28800)").bind(tokenHash,teacherId).run();
 return token;
}
export async function createTeacher(env,{username:login,displayName,password,role="teacher",initial=false}){
 const creds=await createPassword(password,env.TATAME_VAULT_KEY),id=crypto.randomUUID();
 const sql=initial?"INSERT INTO teachers (id,username,display_name,password_salt,password_hash,role,active,created_at) SELECT ?,?,?,?,?,?,1,unixepoch() WHERE NOT EXISTS (SELECT 1 FROM teachers)":"INSERT INTO teachers (id,username,display_name,password_salt,password_hash,role,active,created_at) VALUES (?,?,?,?,?,?,1,unixepoch())";
 const result=await env.DB.prepare(sql).bind(id,username(login),String(displayName||login).trim().slice(0,100),creds.salt,creds.hash,role).run();
 if(result.meta.changes!==1)throw Error("Admin já existe");
 return {id,username:username(login),display_name:String(displayName||login).trim().slice(0,100),role};
}
export {json,digest,b64,unb64,random};
