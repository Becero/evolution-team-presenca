import {onRequest as base} from "../functions/api/base.js";
import {onRequestPost as login} from "../functions/api/auth/login.js";
import {onRequestPost as logout} from "../functions/api/auth/logout.js";
import {onRequestGet as me} from "../functions/api/auth/me.js";
import {onRequestGet as teachersGet,onRequestPost as teachersPost} from "../functions/api/auth/teachers.js";
import {onRequestPost as students} from "../functions/api/auth/students.js";
import {onRequestPost as studentLogin} from "../functions/api/auth/student-login.js";
import {bad} from "../functions/_lib/auth.js";
import * as legacy from "../functions/api/legacy.js";
import * as legacyAdmin from "../functions/api/legacy-admin.js";
import * as enrollment from "../functions/api/enrollment.js";
import * as audit from "../functions/api/audit.js";
import * as terminalCode from "../functions/api/terminal-code.js";
import * as group from "../functions/api/group-enrollment.js";
const routes={
 "/api/enrollment/group/open":{POST:group.open},
 "/api/enrollment/group/submit":{POST:group.submit},
 "/api/enrollment/group/admin/create":{POST:group.create},
 "/api/enrollment/group/admin/revoke":{POST:group.revoke},
 "/api/enrollment/group/admin/list":{POST:group.list},
 "/api/enrollment/group/admin/review":{POST:group.review},
 "/api/terminal/activate":{POST:terminalCode.activate},
 "/api/terminal/admin/list":{POST:terminalCode.list},
 "/api/terminal/admin/configure":{POST:terminalCode.configure},
 "/api/terminal/admin/revoke":{POST:terminalCode.revoke},
 "/api/audit/list":{POST:audit.list},
 "/api/audit/event":{POST:audit.event},
 "/api/legacy/admin/audit":{POST:legacyAdmin.auditEvent},
 "/api/enrollment/admin/list":{POST:enrollment.list},
 "/api/enrollment/admin/create":{POST:enrollment.create},
 "/api/enrollment/admin/revoke":{POST:enrollment.revoke},
 "/api/enrollment/open":{POST:enrollment.open},
 "/api/enrollment/submit":{POST:enrollment.submit},
 "/api/legacy/admin/login":{POST:legacyAdmin.login},
 "/api/legacy/admin/logout":{POST:legacyAdmin.logout},
 "/api/legacy/admin/read":{GET:legacyAdmin.read},
 "/api/legacy/admin/detail":{POST:legacyAdmin.detail},
 "/api/legacy/admin/save":{POST:legacyAdmin.save},
 "/api/legacy/admin/merge-jabbar":{POST:legacyAdmin.mergeJabbar},
 "/api/legacy/setup":{POST:legacy.setup},
 "/api/legacy/login":{POST:legacy.login},
 "/api/legacy/me":{GET:legacy.me},
 "/api/legacy/logout":{POST:legacy.logout},
 "/api/legacy/mark":{POST:legacy.mark},
 "/api/base":{GET:base,PUT:base},
 "/api/auth/login":{POST:login},
 "/api/auth/logout":{POST:logout},
 "/api/auth/me":{GET:me},
 "/api/auth/teachers":{GET:teachersGet,POST:teachersPost},
 "/api/auth/students":{POST:students},
 "/api/auth/student-login":{POST:studentLogin}
};
export default {async fetch(request,env){
 const pathname=new URL(request.url).pathname;
 if(!pathname.startsWith("/api/"))return env.ASSETS.fetch(request);
 const route=routes[pathname],handler=route?.[request.method];
 if(!handler)return bad(route?"Método não permitido.":"Rota inexistente.",route?405:404);
 if(!env.DB)return bad("Banco D1 não configurado.",503);
 try{return await handler({request,env})}catch(e){
  // Fail closed; do not expose SQL, personal data, or error internals.
  console.error("API indisponível:",pathname);
  return bad("Banco indisponível ou limite gratuito atingido. Nenhum registro foi confirmado.",503)
 }
}}
