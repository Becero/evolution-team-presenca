import {bad,originOK,response,clearCookie,digest} from "../../_lib/auth.js";
export async function onRequestPost({request,env}){
 if(!originOK(request))return bad("Origem não autorizada.",403);
 const match=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)et_session=([A-Za-z0-9_-]{30,})/);
 if(match)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(match[1])).run();
 return response({ok:true},200,{"Set-Cookie":clearCookie()});
}
