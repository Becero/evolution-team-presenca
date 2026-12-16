const KEY = 'evolution-team/central-encrypted-v1.json';
const MAX = 12 * 1024 * 1024;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function baseRequest(request,env){
 if(!request.headers.get('oai-authenticated-user-id'))return json({error:'Acesso restrito ao professor.'},401);
 if(!env.BUCKET)return json({error:'Armazenamento central indisponível.'},503);
 try{
  if(request.method==='GET'){
   const object=await env.BUCKET.get(KEY);
   if(!object)return json({revision:null,envelope:null});
   return json({revision:object.etag,envelope:await object.text()})
  }
  if(request.method!=='PUT')return json({error:'Método não permitido.'},405);
  const origin=request.headers.get('Origin');
  if(origin!==new URL(request.url).origin||request.headers.get('X-Tatame-Request')!=='central-v1')return json({error:'Origem da solicitação não autorizada.'},403);
  const current=request.headers.get('X-Tatame-Revision');
  if(current!=='new'&&!/^[0-9a-f]{32}$/i.test(current||''))return json({error:'Versão inválida.'},400);
  const length=Number(request.headers.get('Content-Length')||0);
  if(length>MAX)return json({error:'A base excedeu o limite de 12 MB.'},413);
  const reader=request.body?.getReader();if(!reader)return json({error:'Base vazia.'},400);
  let size=0;const chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();return json({error:'A base excedeu o limite de 12 MB.'},413)}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
  let text=new TextDecoder().decode(bytes),o;
  try{o=JSON.parse(text)}catch{return json({error:'Formato inválido.'},400)}
  if(!o||!Array.isArray(o.salt)||o.salt.length!==16||!Array.isArray(o.iv)||o.iv.length!==12||!o.salt.concat(o.iv).every(n=>Number.isInteger(n)&&n>=0&&n<=255)||typeof o.data!=='string'||!o.data.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(o.data))return json({error:'O armazenamento só aceita uma base criptografada.'},400);
  const onlyIf=current==='new'?new Headers({'If-None-Match':'*'}):{etagMatches:current};
  const object=await env.BUCKET.put(KEY,text,{onlyIf,httpMetadata:{contentType:'application/json'}});
  if(!object)return json({error:'Outro dispositivo atualizou a base. Sincronize e tente novamente.'},409);
  return json({revision:object.etag})
 }catch(e){return json({error:'Falha de comunicação com o banco central. Nenhum registro confirmado.'},503)}
}
