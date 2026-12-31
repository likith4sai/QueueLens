/* Bounded, invite-only pilot release. All constants are application safeguards,
   not a promise of provider quota or protection from distributed denial of service. */
import {DurableObject} from "cloudflare:workers";
import {json,bad,valid,hash,uuid} from "./access.mjs";
export const LIMITS=Object.freeze({workspaces:12,events:20000,optionalEvents:19000,active:200,guestIdentities:2500,staffRows:100,guestStart:60,login:30,join:120,guestCommands:120,staffCommands:180,admin:30,publicSockets:16,guestSockets:48,employeeSockets:16});
export function mode(env){if(env.QL_RELEASE==="pilot"&&env.PHASE1A_LOCAL!=="1"&&env.QL_LEGACY_TEST!=="1"&&valid(env.QL_CREATION_CODE)&&env.RELEASE_GATE)return "pilot";if(!env.QL_RELEASE&&env.PHASE1A_LOCAL==="1")return "local";return null}
export const responseHeaders={"X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
export function securedAsset(res,url){const headers=new Headers(res.headers);for(const [k,v] of Object.entries(responseHeaders))headers.set(k,v);const ws=(url.protocol==="https:"?"wss:":"ws:")+"//"+url.host;headers.set("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' "+ws+"; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");if(url.protocol==="https:")headers.set("Strict-Transport-Security","max-age=31536000");return new Response(res.body,{status:res.status,statusText:res.statusText,headers})}
export async function creationAllowed(code,env){return valid(code)&&await hash(code)===await hash(env.QL_CREATION_CODE)}
export class ReleaseGate extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS pilot_workspace(id TEXT PRIMARY KEY,created INTEGER NOT NULL)")}
 async fetch(req){const u=new URL(req.url),id=u.searchParams.get("id");if(!uuid(id))return bad("Not found",404);
  if(req.method==="GET")return this.sql.exec("SELECT id FROM pilot_workspace WHERE id=?",id).toArray().length?json({ok:true}):bad("Workspace not found",404);
  if(req.method!=="POST")return bad("Not found",404);
  return this.ctx.storage.transactionSync(()=>{if(this.sql.exec("SELECT count(*) n FROM pilot_workspace").one().n>=LIMITS.workspaces)return bad("Pilot workspace limit reached. Contact the operator.",429);this.sql.exec("INSERT INTO pilot_workspace VALUES (?,?)",id,Date.now());return json({ok:true},201)});
 }
}
export const gate=(env,id,method="GET")=>env.RELEASE_GATE.get(env.RELEASE_GATE.idFromName("pilot-v1")).fetch("https://internal.invalid/workspace?id="+id,{method});
export function plainObject(b){return !!b&&typeof b==="object"&&!Array.isArray(b)}
const pos=x=>Number.isSafeInteger(x)&&x>0;
const schema={
 issue:{service_id:pos},call:{counter_id:pos},recall:{ticket:pos},requeue:{ticket:pos},transfer:{ticket:pos,service_id:pos},start:{ticket:pos},complete:{ticket:pos},no_show:{ticket:pos},cancel:{ticket:pos},
 counter_drain:{id:pos,enabled:x=>typeof x==="boolean"},counter_open:{id:pos,enabled:x=>typeof x==="boolean"},service_intake:{id:pos,enabled:x=>typeof x==="boolean"},intake:{accepting:x=>typeof x==="boolean"},
 service:{name:x=>typeof x==="string"&&x.trim().length>0&&x.length<=60,minutes:pos,target:pos,id:x=>x==null||pos(x)},
 counter:{name:x=>typeof x==="string"&&x.trim().length>0&&x.length<=60,service_ids:x=>Array.isArray(x)&&x.length>0&&x.length<=12&&x.every(pos),id:x=>x==null||pos(x)}
};
export function validCommand(b){if(!plainObject(b)||!uuid(b.key)||!Object.hasOwn(schema,b.action))return false;const shape=schema[b.action];return Object.keys(b).every(k=>k==="key"||k==="action"||Object.hasOwn(shape,k))&&Object.entries(shape).every(([k,f])=>f(b[k]))}
export const throttle=(w,key,max)=>w.ctx.storage.transactionSync(()=>{
 const minute=Math.floor(Date.now()/60000),row=w.one("SELECT minute,n FROM ql_rate WHERE bucket=?",key);
 if(row?.minute===minute&&row.n>=max)return false;
 w.sql.exec("INSERT INTO ql_rate VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET minute=excluded.minute,n=CASE WHEN minute=excluded.minute THEN n+1 ELSE 1 END",key,minute);return true;
});
export const limited=()=>json({error:"Too many requests. Please wait a minute and try again."},429,{"Retry-After":"60"});
