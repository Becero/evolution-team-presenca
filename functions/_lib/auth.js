const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4)),c=>c.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const digest=async s=>b64(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:unb64(salt),iterations:310000,hash:"SHA-256"},key,256);
 return b64(bits);
}
function same(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
export function response(data,status=200,headers={}){return json(data,status,headers)}
export function bad(message,status=400){return json({error:message},status)}
export async function body(request){try{return await request.json()}catch{return null}}
export function originOK(request){const origin=request.headers.get("Origin");return !!origin&&origin===new URL(request.url).origin}
export async function createPassword(password){
 if(typeof password!=="string"||password.length<12)throw new Error("A senha deve ter pelo menos 12 caracteres.");
 const salt=b64(random(16));return {salt,hash:await passwordHash(password,salt)};
}
export async function verifyPassword(password,salt,expected){
 if(typeof password!=="string"||typeof salt!=="string"||typeof expected!=="string")return false;
 try{return same(await passwordHash(password,salt),expected)}catch{return false}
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
export async function createTeacher(env,{username:login,displayName,password,role="teacher"}){
 const creds=await createPassword(password),id=crypto.randomUUID();
 await env.DB.prepare("INSERT INTO teachers (id,username,display_name,password_salt,password_hash,role,active,created_at) VALUES (?,?,?,?,?,?,1,unixepoch())")
 .bind(id,username(login),String(displayName||login).trim().slice(0,100),creds.salt,creds.hash,role).run();
 return {id,username:username(login),display_name:String(displayName||login).trim().slice(0,100),role};
}
export {json,digest,b64,unb64,random};
