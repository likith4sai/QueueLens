import {LIMITS,throttle,limited} from "./release.mjs";
/* Scoped local-first capability login. No custom authentication cryptography:
   random UUIDs, SHA-256 of high-entropy capabilities, browser HttpOnly cookies. */
export const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY",...headers}});
export const bad=(error,status=400)=>json({error},status);
export const token=()=>crypto.randomUUID()+crypto.randomUUID();
export const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
export const valid=s=>typeof s==="string"&&s.length===72&&uuid(s.slice(0,36))&&uuid(s.slice(36));
export const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
export const bearer=req=>req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1]??"";
export const roles=["manager","staff","guest"];
const prefixes={manager:"QLO",staff:"QLS",guest:"QLG"};
export const makeCode=(role,id,raw)=>prefixes[role]+"."+id+"."+raw;
function secret(code,role,id){if(typeof code!=="string")return null;const [prefix,workspace,raw,...rest]=code.trim().split(".");return rest.length===0&&prefix===prefixes[role]&&workspace===id&&valid(raw)?raw:null}
const DAY=86400000, lifetime={manager:14*DAY,staff:7*DAY,guest:7*DAY};
export function cookie(req,role,raw,age){
 const u=new URL(req.url),id=u.searchParams.get("workspace_id");
 return "ql_"+role+"="+raw+"; Path=/api/w/"+id+"/; Max-Age="+age+"; HttpOnly; SameSite=Strict"+(u.protocol==="https:"?"; Secure":"");
}
export function roleOf(req){const role=req.headers.get("X-QL-Role")||new URL(req.url).searchParams.get("role");return roles.includes(role)?role:null}
function cookieValue(req,role){const prefix="ql_"+role+"=";return (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(prefix))?.slice(prefix.length)??""}
export function sameOrigin(req){
 const origin=req.headers.get("Origin"),expected=new URL(req.url).origin;
 return origin===expected&&req.headers.get("Sec-Fetch-Site")!=="cross-site";
}
export async function readBody(req){
 if(!req.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))throw Error("JSON required");
 if(Number(req.headers.get("Content-Length")||0)>16384)throw Error("Request too large");
 // Bound actual bytes too, including chunked requests.
 const reader=req.body?.getReader();if(!reader)throw Error("JSON required");
 const decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16384){await reader.cancel();throw Error("Request too large")}text+=decoder.decode(value,{stream:true})}text+=decoder.decode();return JSON.parse(text)}finally{reader.releaseLock()}
}
export class Access{
 constructor(w){this.w=w;this.sql=w.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_session(hash TEXT PRIMARY KEY,role TEXT NOT NULL,actor TEXT NOT NULL,expires INTEGER NOT NULL)");
  this.sql.exec("CREATE INDEX IF NOT EXISTS ql_session_actor ON ql_session(role,actor)");
  this.sql.exec("CREATE INDEX IF NOT EXISTS ql_session_expiry ON ql_session(expires)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_staff_access(id TEXT PRIMARY KEY,name TEXT NOT NULL,invite_hash TEXT UNIQUE,invite_expires INTEGER NOT NULL,redeemed INTEGER,revoked INTEGER)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_guest_access(actor TEXT PRIMARY KEY,recovery_hash TEXT UNIQUE,expires INTEGER NOT NULL)");
 }
 sweep(){
  const now=Date.now(),cutoff=new Date(now-30*DAY).toISOString();
  const last=this.w.one("SELECT at FROM ql_maintenance WHERE id=1")?.at??0;if(now-last<3600000)return;
  this.w.ctx.storage.transactionSync(()=>{
   this.sql.exec("DELETE FROM ql_session WHERE expires<=?",now);
   // An unadmitted identity lasts one hour; active tickets are never removed by retention.
   const actors=this.w.rows("SELECT actor FROM ql_guest_access g WHERE (g.expires<=? AND NOT EXISTS (SELECT 1 FROM ql_ticket t WHERE t.guest_hash=g.actor)) OR EXISTS (SELECT 1 FROM ql_ticket t WHERE t.guest_hash=g.actor AND t.ended_at<=?)",now,cutoff);
   for(const {actor} of actors){this.sql.exec("DELETE FROM ql_session WHERE role='guest' AND actor=?",actor);this.sql.exec("UPDATE ql_operation SET actor='expired_guest' WHERE actor=?",actor);this.sql.exec("UPDATE ql_ticket SET guest_hash=NULL WHERE guest_hash=?",actor);this.sql.exec("DELETE FROM ql_guest_access WHERE actor=?",actor)}
   this.sql.exec("DELETE FROM ql_staff_access WHERE (redeemed IS NULL AND invite_expires<=?) OR (revoked IS NOT NULL AND revoked<=?)",now,now-30*DAY);
   this.sql.exec("INSERT INTO ql_maintenance VALUES(1,?) ON CONFLICT(id) DO UPDATE SET at=excluded.at",now);
  });this.closeRevoked();
 }
 async prepare(role,actor){
  const raw=token(),sid=await hash(raw),expires=Date.now()+lifetime[role];return {raw,sid,role,actor,expires};
 }
 insert(s){
  this.sql.exec("DELETE FROM ql_session WHERE expires<=?",Date.now());
  this.sql.exec("INSERT INTO ql_session VALUES (?,?,?,?)",s.sid,s.role,s.actor,s.expires);
  this.sql.exec("DELETE FROM ql_session WHERE hash IN (SELECT hash FROM ql_session WHERE role=? AND actor=? ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET 8)",s.role,s.actor);
 }
 reply(req,s,data,status=200){return json({...data,role:s.role,actor:s.actor},status,{"Set-Cookie":cookie(req,s.role,s.raw,Math.floor(lifetime[s.role]/1000))})}
 validScope(scope){
  if(!scope?.sid)return false;
  const s=this.w.one("SELECT role,actor,expires FROM ql_session WHERE hash=?",scope.sid);
  return !!s&&s.expires>Date.now()&&s.role===scope.role&&s.actor===scope.h&&(s.role!=="guest"||this.guestAlive(s.actor));
 }
 async scope(req,role=roleOf(req)){
  if(!role)return null;const raw=cookieValue(req,role);if(!valid(raw))return null;
  const sid=await hash(raw),s=this.w.one("SELECT * FROM ql_session WHERE hash=? AND role=? AND expires>?",sid,role,Date.now());
  return s&&(s.role!=="guest"||this.guestAlive(s.actor))?{role:s.role,h:s.actor,sid}:null;
 }
 guestAlive(actor){const row=this.w.one("SELECT expires FROM ql_guest_access WHERE actor=?",actor);if(!row)return false;const t=this.w.one("SELECT status,ended_at FROM ql_ticket WHERE guest_hash=?",actor);return t?!t.ended_at||Date.parse(t.ended_at)>Date.now()-30*DAY:row.expires>Date.now()}
 closeRevoked(){
  for(const ws of this.w.ctx.getWebSockets()){try{const s=ws.deserializeAttachment();if(s.sid&&!this.validScope(s))ws.close(1008,"Session ended")}catch{}}
 }
 list(){return this.w.rows("SELECT id,name,invite_expires,redeemed,revoked FROM ql_staff_access ORDER BY rowid DESC LIMIT 100").map(x=>({...x,status:x.revoked?"revoked":x.redeemed?"active":x.invite_expires<=Date.now()?"expired":"invited"}))}
 async handle(req,b){
  const id=new URL(req.url).searchParams.get("workspace_id"),role=roleOf(req),scope=await this.scope(req),now=Date.now();
  const manager=scope?.role==="manager";
  if(b?.action==="login"){
   if(!roles.includes(b.role)||role!==b.role)return bad("Invalid role");
   if(!throttle(this.w,"login",LIMITS.login))return limited();
   const raw=secret(b.code,b.role,id);if(!raw)return bad("Invalid or expired access code",403);
   const h=await hash(raw),s=await this.prepare(b.role,b.role==="manager"?"owner":"");
   const result=this.w.ctx.storage.transactionSync(()=>{
    if(b.role==="manager"){if(h!==this.w.meta()?.manager_hash)return false}
    else if(b.role==="staff"){
     const row=this.w.one("SELECT id FROM ql_staff_access WHERE invite_hash=? AND invite_expires>? AND redeemed IS NULL AND revoked IS NULL",h,now);
     if(!row)return false;s.actor=row.id;
     this.sql.exec("UPDATE ql_staff_access SET redeemed=?,invite_hash=NULL WHERE id=?",now,row.id);
    }else{
     const row=this.w.one("SELECT actor FROM ql_guest_access WHERE recovery_hash=? AND expires>?",h,now);
     if(!row||!this.guestAlive(row.actor))return false;
     // Never replace a different active ticket already owned by this browser.
     if(scope?.role==="guest"&&scope.h!==row.actor&&this.w.one("SELECT number FROM ql_ticket WHERE guest_hash=? AND status IN ('WAITING','CALLED','IN_SERVICE')",scope.h))return false;
     s.actor=row.actor;
    }
    this.insert(s);return true;
   });
   return result?this.reply(req,s,{}):bad("Invalid or expired access code",403);
  }
  if(b?.action==="guest_start"&&role==="guest"){
   if(scope)return json({role:"guest",actor:scope.h});
   if(!throttle(this.w,"guest_start",LIMITS.guestStart))return limited();
   const actor=await hash(token()),s=await this.prepare("guest",actor);
   const added=this.w.ctx.storage.transactionSync(()=>{if(!this.w.meta()||this.w.one("SELECT count(*) n FROM ql_guest_access").n>=LIMITS.guestIdentities)return false;this.sql.exec("INSERT INTO ql_guest_access(actor,recovery_hash,expires) VALUES (?,NULL,?)",actor,now+3600000);this.insert(s);return true});
   return added?this.reply(req,s,{},201):bad("Guest capacity reached. Contact the operator.",429);
  }
  if(b?.action==="logout"&&role){
   if(scope)this.sql.exec("DELETE FROM ql_session WHERE hash=?",scope.sid);this.closeRevoked();
   return json({ok:true},200,{"Set-Cookie":cookie(req,role,"",0)});
  }
  if(b?.action==="guest_reset"&&scope?.role==="guest"){
   const t=this.w.one("SELECT status FROM ql_ticket WHERE guest_hash=?",scope.h);
   if(t&&["WAITING","CALLED","IN_SERVICE"].includes(t.status))return bad("Finish or cancel your active ticket first",409);
   this.w.ctx.storage.transactionSync(()=>{this.sql.exec("DELETE FROM ql_session WHERE role='guest' AND actor=?",scope.h);this.sql.exec("DELETE FROM ql_guest_access WHERE actor=?",scope.h);this.sql.exec("UPDATE ql_ticket SET guest_hash=NULL WHERE guest_hash=?",scope.h);this.sql.exec("UPDATE ql_operation SET actor='expired_guest' WHERE actor=?",scope.h)});
   this.closeRevoked();return json({ok:true},200,{"Set-Cookie":cookie(req,"guest","",0)});
  }
  if(b?.action==="guest_code"&&scope?.role==="guest"){
   // Only create recovery material after admission; rotating a code preserves the ticket.
   if(!this.w.one("SELECT number FROM ql_ticket WHERE guest_hash=?",scope.h))return bad("Join the queue first",409);
   if(!throttle(this.w,"guest_code",LIMITS.guestCommands))return limited();
   const raw=token(),h=await hash(raw);
   if(!this.validScope(scope))return bad("Session ended",403);
   this.sql.exec("UPDATE ql_guest_access SET recovery_hash=?,expires=? WHERE actor=?",h,now+30*DAY,scope.h);
   return json({code:makeCode("guest",id,raw)});
  }
  if(!manager)return bad("Manager access required",403);
  if(!throttle(this.w,"admin",LIMITS.admin))return limited();
  if(b?.action==="workspace_delete"){if(b.confirm!=="DELETE")return bad("Explicit deletion confirmation required");if(!this.validScope(scope))return bad("Session ended",403);this.w.deleteWorkspace();return json({ok:true},200,{"Set-Cookie":cookie(req,"manager","",0)})}
  if(b?.action==="invite"){
   const name=typeof b.name==="string"?b.name.trim().slice(0,60):"";if(!name)return bad("Enter staff member name");
   const raw=token(),h=await hash(raw),actor=crypto.randomUUID();
   const result=this.w.ctx.storage.transactionSync(()=>{
    if(!this.validScope(scope))return false;
    if(this.w.one("SELECT count(*) n FROM ql_staff_access").n>=LIMITS.staffRows)return false;
    if(this.w.one("SELECT count(*) n FROM ql_staff_access WHERE revoked IS NULL AND (redeemed IS NOT NULL OR invite_expires>?)",now).n>=25)return false;
    this.sql.exec("INSERT INTO ql_staff_access VALUES (?,?,?,?,NULL,NULL)",actor,name,h,now+DAY);return true;
   });
   return result?json({code:makeCode("staff",id,raw),staff:this.list()},201):bad("Staff limit reached or session ended",409);
  }
  if(b?.action==="revoke"&&uuid(b.id)){
   if(!this.validScope(scope))return bad("Session ended",403);
   this.w.ctx.storage.transactionSync(()=>{this.sql.exec("UPDATE ql_staff_access SET revoked=?,invite_hash=NULL WHERE id=?",now,b.id);this.sql.exec("DELETE FROM ql_session WHERE role='staff' AND actor=?",b.id)});
   this.closeRevoked();return json({staff:this.list()});
  }
  if(b?.action==="owner_rotate"){
   const raw=secret(b.code,"manager",id);if(!raw)return bad("Prepare and save the replacement code before rotation");
   const h=await hash(raw),s=await this.prepare("manager","owner");
   const result=this.w.ctx.storage.transactionSync(()=>{
    if(!this.validScope(scope))return false;
    this.sql.exec("UPDATE ql_workspace SET manager_hash=? WHERE id=1",h);
    this.sql.exec("DELETE FROM ql_session WHERE role='manager'");this.insert(s);return true;
   });
   if(!result)return bad("Session ended",403);
   this.closeRevoked();return this.reply(req,s,{ok:true});
  }
  return bad("Unknown access action",400);
 }
}
