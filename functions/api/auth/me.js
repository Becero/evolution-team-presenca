import {response,session} from "../../_lib/auth.js";
export async function onRequestGet({request,env}){
 const user=await session(request,env);
 if(user)return response({authenticated:true,user:{username:user.username,displayName:user.display_name,role:user.role},setupRequired:false,vaultKey:typeof env.TATAME_VAULT_KEY==="string"&&env.TATAME_VAULT_KEY.length>=43?env.TATAME_VAULT_KEY:null});
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM teachers").first();
 return response({authenticated:false,setupRequired:!count||count.total===0});
}
