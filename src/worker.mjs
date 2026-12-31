import { DurableObject } from "cloudflare:workers";
import { Access,json,bad,token,valid,uuid,hash,bearer,makeCode,roleOf,sameOrigin,readBody } from "./access.mjs";
import {LIMITS,mode,securedAsset,creationAllowed,gate,plainObject,validCommand,throttle,limited} from "./release.mjs";
export {ReleaseGate} from "./release.mjs";
const clean=(x,n=60)=>typeof x==="string"?x.trim().slice(0,n):"";
const presets={
 food:["Food Court",["Order pickup","New order","Customer assistance"]],
 bank:["Bank Branch",["General banking","Account services","Cash desk"]],
 campus:["University Office",["Student services","Admissions","Documents"]],
 salon:["Salon",["Haircut","Styling","Consultation"]],
 event:["Event Centre",["Registration","Entry assistance","Information"]]
};
export default {async fetch(req,env){try{
 const u=new URL(req.url),release=mode(env);
 if(!u.pathname.startsWith("/api/"))return env.ASSETS?securedAsset(await env.ASSETS.fetch(req),u):bad("Frontend unavailable",404);
 if(!release)return bad("QueueLens API disabled",403);
 if(release==="pilot"&&u.protocol!=="https:")return bad("HTTPS required",403);
 if(u.pathname==="/api/health"&&req.method==="GET")return json({ok:true,phase:"6A",mode:release});
 const legacy=release==="local"&&env.QL_LEGACY_TEST==="1"&&req.headers.get("X-QL-Session")!=="1"&&!roleOf(req);
 if(!legacy&&(req.method!=="GET"||req.headers.get("Upgrade")?.toLowerCase()==="websocket")&&!sameOrigin(req))return bad("Origin not allowed",403);
 if(u.pathname==="/api/workspaces"&&req.method==="POST"){
  let b;try{b=await readBody(req)}catch{return bad("Invalid JSON or request size")}
  if(!plainObject(b))return bad("Invalid request");
  if(release==="pilot"&&!await creationAllowed(b.creation_code,env))return bad("Pilot creation code required",403);
  const preset=typeof b?.preset==="string"&&Object.hasOwn(presets,b.preset)?presets[b.preset]:null;if(!preset)return bad("Choose a valid template");
  const id=crypto.randomUUID(),manager=token(),staff=token();
  if(release==="pilot"){const reserved=await gate(env,id,"POST");if(!reserved.ok)return reserved;}
  const obj=env.QUEUES.get(env.QUEUES.idFromName(id)),target=new URL(req.url);
  target.pathname="/init";target.searchParams.set("workspace_id",id);
  const r=await obj.fetch(new Request(target,{method:"POST",body:JSON.stringify({managerHash:await hash(manager),staffHash:await hash(staff),name:clean(b.name)||preset[0],services:preset[1],legacy,id,manager})}));
  if(!r.ok)return bad("Initialization failed",500);
  return legacy?json({id,manager,staff},201):r;
 }
 const match=u.pathname.match(/^\/api\/w\/([0-9a-f-]{36})\/(public|state|ticket|join|command|ws|events|access|session|staff)$/);
 if(!match||!uuid(match[1]))return bad("Not found",404);
 if(release==="pilot"){const registered=await gate(env,match[1]);if(!registered.ok)return registered;}
 const target=new URL(req.url);target.pathname="/"+match[2];target.searchParams.set("workspace_id",match[1]);
 return await env.QUEUES.get(env.QUEUES.idFromName(match[1])).fetch(new Request(target,req));
}catch{console.error("QueueLens request failed");return bad("Unexpected server error",500)}}};
export class Workspace extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);this.ctx=ctx;this.sql=ctx.storage.sql;this.release=mode(env);this.legacy=this.release==="local"&&env.QL_LEGACY_TEST==="1";
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_workspace(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, accepting INTEGER NOT NULL, manager_hash TEXT NOT NULL, staff_hash TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_service(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 120), target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 240), enabled INTEGER NOT NULL DEFAULT 1)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_counter(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, service_ids TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_ticket(number INTEGER PRIMARY KEY AUTOINCREMENT, guest_hash TEXT UNIQUE, service_id INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('WAITING','CALLED','IN_SERVICE','COMPLETED','CANCELLED','NO_SHOW')), counter_id INTEGER, joined_at TEXT NOT NULL, called_at TEXT, started_at TEXT, ended_at TEXT, source TEXT NOT NULL)");
  // Additive migration: retain ticket identity, recovery hash, and original admission.
  this.ctx.storage.transactionSync(()=>{
   const cols=this.rows("PRAGMA table_info(ql_ticket)");
   if(!cols.some(x=>x.name==="queue_order")){this.sql.exec("ALTER TABLE ql_ticket ADD COLUMN queue_order INTEGER NOT NULL DEFAULT 0");this.sql.exec("UPDATE ql_ticket SET queue_order=number")}
   if(!cols.some(x=>x.name==="initial_service_id")){this.sql.exec("ALTER TABLE ql_ticket ADD COLUMN initial_service_id INTEGER");this.sql.exec("UPDATE ql_ticket SET initial_service_id=service_id")}
   if(!this.rows("PRAGMA table_info(ql_counter)").some(x=>x.name==="draining"))this.sql.exec("ALTER TABLE ql_counter ADD COLUMN draining INTEGER NOT NULL DEFAULT 0");
   if(!this.rows("PRAGMA table_info(ql_counter)").some(x=>x.name==="on_break"))this.sql.exec("ALTER TABLE ql_counter ADD COLUMN on_break INTEGER NOT NULL DEFAULT 0");
   this.sql.exec("CREATE INDEX IF NOT EXISTS ql_queue_order ON ql_ticket(status,queue_order)");
  });
  this.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS ql_one_active ON ql_ticket(counter_id) WHERE status IN ('CALLED','IN_SERVICE')");
  this.sql.exec("CREATE INDEX IF NOT EXISTS ql_waiting ON ql_ticket(status,service_id,number)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_event(revision INTEGER PRIMARY KEY, type TEXT NOT NULL, actor TEXT NOT NULL, ticket INTEGER, counter INTEGER, service INTEGER, at TEXT NOT NULL, detail TEXT)");
  if(!this.rows("PRAGMA table_info(ql_event)").some(x=>x.name==="schema_version"))this.sql.exec("ALTER TABLE ql_event ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_operation(key TEXT PRIMARY KEY, actor TEXT NOT NULL, fingerprint TEXT NOT NULL, response TEXT NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_rate(bucket TEXT PRIMARY KEY,minute INTEGER NOT NULL,n INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS ql_maintenance(id INTEGER PRIMARY KEY CHECK(id=1),at INTEGER NOT NULL)");
  this.access=new Access(this);
  if(this.meta()&&!this.one("SELECT revision FROM ql_event WHERE type='CONFIG_SNAPSHOT' AND schema_version=2 LIMIT 1"))this.ctx.storage.transactionSync(()=>this.advance("CONFIG_SNAPSHOT","system"));
 }
 rows(q,...a){return this.sql.exec(q,...a).toArray()}
 one(q,...a){return this.rows(q,...a)[0]}
 meta(){return this.one("SELECT * FROM ql_workspace WHERE id=1")}
 services(){return this.rows("SELECT * FROM ql_service ORDER BY id")}
 counters(){return this.rows("SELECT * FROM ql_counter ORDER BY id").map(c=>({...c,service_ids:JSON.parse(c.service_ids)}))}
 available(id){return this.meta().revision<LIMITS.optionalEvents&&!!this.meta().accepting&&!!this.one("SELECT enabled FROM ql_service WHERE id=? AND enabled=1",id)&&this.counters().some(c=>c.enabled&&!c.draining&&c.service_ids.includes(id))}
 configuration(){return {accepting:!!this.meta().accepting,services:this.services(),counters:this.counters()}}
 advance(type,role,ticket=null,counter=null,service=null,detail=null,at=new Date().toISOString()){
  if(["CONFIG_SNAPSHOT","SERVICE_CONFIG","COUNTER_CONFIG","COUNTER_OPEN","INTAKE","SERVICE_INTAKE","COUNTER_DRAIN"].includes(type))detail=JSON.stringify(this.configuration());
  this.sql.exec("UPDATE ql_workspace SET revision=revision+1 WHERE id=1");
  this.sql.exec("INSERT INTO ql_event(revision,type,actor,ticket,counter,service,at,detail,schema_version) VALUES (?,?,?,?,?,?,?,?,?)",this.meta().revision,type,role,ticket,counter,service,at,detail,["RECALL","REQUEUE","TRANSFER","SERVICE_INTAKE","COUNTER_DRAIN"].includes(type)?3:2);
 }
 positions(t,services,counters){
  if(t.status!=="WAITING")return {ahead:0,eta:null};
  const ahead=this.one("SELECT count(*) n FROM ql_ticket WHERE status='WAITING' AND service_id=? AND queue_order<?",t.service_id,t.queue_order).n;
  const eligible=counters.filter(c=>c.enabled&&!c.draining&&c.service_ids.includes(t.service_id));
  if(!eligible.length)return {ahead,eta:null};
  const svc=services.find(s=>s.id===t.service_id);
  const occupied=new Set(this.rows("SELECT counter_id FROM ql_ticket WHERE status IN ('CALLED','IN_SERVICE')").map(x=>x.counter_id));
  // Configured-duration baseline; shared counters and variable arrivals make this approximate.
  const idle=eligible.filter(c=>!occupied.has(c.id)).length;
  return {ahead,eta:ahead<idle?0:Math.ceil((ahead-idle+1)*svc.minutes/eligible.length)};
 }
 snapshot(role,h){
  const m=this.meta();if(!m)return null;
  const services=this.services(),counters=this.counters();
  const view={history_limit:LIMITS.events,admissions_paused:m.revision>=LIMITS.optionalEvents,revision:m.revision,name:m.name,accepting:!!m.accepting,services:services.map(s=>({...s,enabled:!!s.enabled,available:m.revision<LIMITS.optionalEvents&&!!m.accepting&&!!s.enabled&&counters.some(c=>c.enabled&&!c.draining&&c.service_ids.includes(s.id))})),counters:counters.map(c=>({...c,enabled:!!c.enabled}))};
  if(role==="guest"){
   const t=this.one("SELECT number,service_id,initial_service_id,queue_order,status,counter_id,joined_at,called_at,started_at,ended_at FROM ql_ticket WHERE guest_hash=?",h);
   if(!t)return {...view,ticket:null};
   return {...view,ticket:t,...this.positions(t,services,counters)};
  }
  const active=this.rows("SELECT number,service_id,initial_service_id,queue_order,status,counter_id,joined_at,called_at,started_at,ended_at,source FROM ql_ticket WHERE status IN ('WAITING','CALLED','IN_SERVICE') ORDER BY queue_order,number LIMIT 250");
  if(role==="public")return {...view,active:active.filter(t=>t.status==="CALLED"||t.status==="IN_SERVICE").map(({number,service_id,status,counter_id})=>({number,service_id,status,counter_id})),waiting:this.rows("SELECT service_id,count(*) count FROM ql_ticket WHERE status='WAITING' GROUP BY service_id")};
  const counts=Object.fromEntries(this.rows("SELECT status,count(*) n FROM ql_ticket GROUP BY status").map(x=>[x.status,x.n]));
  const recent=this.rows("SELECT number,service_id,status,counter_id,joined_at,called_at,started_at,ended_at,source FROM ql_ticket WHERE status IN ('COMPLETED','CANCELLED','NO_SHOW') ORDER BY number DESC LIMIT 20");
  return {...view,active,counts,recent};
 }
 broadcast(){const cache=new Map();for(const ws of this.ctx.getWebSockets()){try{const scope=ws.deserializeAttachment();if(scope.sid&&!this.access.validScope(scope)){ws.close(1008,"Session ended");continue}const key=scope.role==="guest"?"guest:"+scope.h:scope.role==="public"?"public":"employee";if(!cache.has(key))cache.set(key,JSON.stringify(this.snapshot(scope.role,scope.h)));const payload=cache.get(key);if(payload!=="null")ws.send(payload);}catch{try{ws.close(1011,"Update failed")}catch{}}}}
 deleteWorkspace(){this.ctx.storage.transactionSync(()=>{for(const table of ["ql_session","ql_staff_access","ql_guest_access","ql_operation","ql_event","ql_ticket","ql_counter","ql_service","ql_rate","ql_maintenance","ql_workspace"])this.sql.exec("DELETE FROM "+table)});for(const ws of this.ctx.getWebSockets())try{ws.close(1008,"Workspace deleted")}catch{}}
 async legacyScope(raw){
  if(!valid(raw))return null;const h=await hash(raw),m=this.meta();
  if(h===m.manager_hash)return {role:"manager",h};
  if(h===m.staff_hash)return {role:"staff",h};
  return this.one("SELECT number FROM ql_ticket WHERE guest_hash=?",h)?{role:"guest",h}:null;
 }
 async fetch(req){
  const path=new URL(req.url).pathname,legacy=this.legacy&&req.headers.get("X-QL-Session")!=="1"&&!roleOf(req);
  if(path==="/init"&&req.method==="POST"){
   const b=await req.json();
   this.ctx.storage.transactionSync(()=>{
    if(this.meta())return;
    this.sql.exec("INSERT INTO ql_workspace VALUES (1,?,1,?,?,0)",b.name,b.managerHash,b.staffHash);
    for(const name of b.services)this.sql.exec("INSERT INTO ql_service(name,minutes,target) VALUES (?,5,15)",name);
    const list=this.services();this.sql.exec("INSERT INTO ql_counter(name,service_ids) VALUES (?,?)","Counter 1",JSON.stringify(list.map(s=>s.id)));
    this.sql.exec("INSERT INTO ql_counter(name,service_ids) VALUES (?,?)","Counter 2",JSON.stringify(list.map(s=>s.id)));
    this.advance("CONFIG_SNAPSHOT","system");
   });
   if(b.legacy)return json({ok:true});
   const session=await this.access.prepare("manager","owner");this.access.insert(session);
   return this.access.reply(req,session,{id:b.id,recoveryCode:makeCode("manager",b.id,b.manager)},201);
  }
  if(!this.meta())return bad("Workspace not found",404);
  if(!legacy)this.access.sweep();
  if(path==="/access"&&req.method==="POST"){
   let b;try{b=await readBody(req)}catch{return bad("Invalid JSON or request size")}
   if(!plainObject(b))return bad("Invalid request");
   return this.access.handle(req,b);
  }
  if(path==="/session"&&req.method==="GET"){
   const scope=await this.access.scope(req);return scope?json({role:scope.role,actor:scope.h,hasTicket:scope.role==="guest"&&!!this.one("SELECT number FROM ql_ticket WHERE guest_hash=?",scope.h)}):bad("Session expired or missing",401);
  }
  if(path==="/staff"&&req.method==="GET"){
   const scope=await this.access.scope(req);return scope?.role==="manager"?json({staff:this.access.list()}):bad("Manager access required",403);
  }
  if(path==="/public"&&req.method==="GET")return json(this.snapshot("public"));
  if(path==="/ws"&&req.method==="GET"){
   if(req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return bad("Upgrade required",426);
   const offered=(req.headers.get("Sec-WebSocket-Protocol")??"").split(",").map(s=>s.trim());
   if(!offered.includes("queuelens"))return bad("Forbidden",403);
   const auth=offered.find(s=>s.startsWith("ql-auth."));
   const requested=roleOf(req);const scope=requested?await this.access.scope(req,requested):auth&&legacy?await this.legacyScope(auth.slice(8)):auth?null:{role:"public",h:null};
   if(!scope)return bad("Forbidden",403);
   this.access.closeRevoked();
   const group=r=>r==="public"?"publicSockets":r==="guest"?"guestSockets":"employeeSockets";
   if(this.ctx.getWebSockets().filter(ws=>group(ws.deserializeAttachment()?.role)===group(scope.role)).length>=LIMITS[group(scope.role)])return limited();
   const [client,server]=Object.values(new WebSocketPair());this.ctx.acceptWebSocket(server);server.serializeAttachment({...scope,opened:Date.now()});
   if(await this.ctx.storage.getAlarm()===null)await this.ctx.storage.setAlarm(Date.now()+15*60000);
   server.send(JSON.stringify(this.snapshot(scope.role,scope.h)));
   return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":"queuelens"}});
  }
  if(path==="/join"&&req.method==="POST"){
   const raw=bearer(req);const scope=legacy&&valid(raw)?{role:"guest",h:await hash(raw)}:await this.access.scope(req);
   if(scope?.role!=="guest")return bad("Guest session required",403);
   let b;try{b=await readBody(req)}catch{return bad("Invalid JSON or request size")}
   if(!Number.isInteger(b?.service_id)||b.service_id<1)return bad("Invalid service");
   if(!legacy&&!throttle(this,"join",LIMITS.join))return limited();
   const h=scope.h,m=this.meta();if(h===m.manager_hash||h===m.staff_hash)return bad("Guest credential required",403);
   const result=this.ctx.storage.transactionSync(()=>{
    if(!legacy&&!this.access.validScope(scope))return {error:"Session ended"};
    const prior=this.one("SELECT number,initial_service_id FROM ql_ticket WHERE guest_hash=?",h);
    if(prior)return prior.initial_service_id===b.service_id?{replayed:true,number:prior.number}:{error:"Credential already used for another service"};
    if(this.meta().revision>=LIMITS.optionalEvents)return {error:"Workspace history limit approaching. Contact the operator."};
    const svc=this.one("SELECT * FROM ql_service WHERE id=?",b.service_id);
    if(!svc||!this.available(svc.id))return {error:"Queue closed for this service: no available counter or intake paused"};
    if(this.one("SELECT count(*) n FROM ql_ticket WHERE status IN ('WAITING','CALLED','IN_SERVICE')").n>=200)return {error:"Queue capacity reached"};
    this.sql.exec("INSERT INTO ql_ticket(guest_hash,service_id,initial_service_id,queue_order,status,joined_at,source) VALUES (?,?,?,?,'WAITING',?,'VIRTUAL')",h,svc.id,svc.id,this.meta().revision+1,new Date().toISOString());
    if(!legacy)this.sql.exec("UPDATE ql_guest_access SET expires=? WHERE actor=?",Date.now()+30*86400000,h);
    const n=this.one("SELECT number FROM ql_ticket WHERE guest_hash=?",h).number;this.advance("JOIN","guest",n,null,svc.id,JSON.stringify({source:"VIRTUAL"}),this.one("SELECT joined_at FROM ql_ticket WHERE number=?",n).joined_at);return {number:n,replayed:false};
   });
   if(result.error)return bad(result.error,409);if(!result.replayed)this.broadcast();
   return json(this.snapshot("guest",h),result.replayed?200:201);
  }
  const scope=legacy?await this.legacyScope(bearer(req)):await this.access.scope(req);if(!scope)return bad("Forbidden",403);
  if(path==="/events"&&req.method==="GET"){
   if(scope.role!=="manager")return bad("Manager access required",403);
   const u=new URL(req.url),after=Number(u.searchParams.get("after")??0),until=Number(u.searchParams.get("until")??this.meta().revision);
   if(!Number.isSafeInteger(after)||!Number.isSafeInteger(until)||after<0||until<after||until>this.meta().revision)return bad("Invalid export cursor");
   const events=this.rows("SELECT revision,type,actor,ticket,counter,service,at,detail,schema_version FROM ql_event WHERE revision>? AND revision<=? ORDER BY revision LIMIT 500",after,until);
   const next=events.length?events.at(-1).revision:after;
   return json({until,next,done:next===until,as_of:new Date().toISOString(),dataset_kind:this.release==="pilot"?"PILOT_OPERATIONAL":"LOCAL_DEMO",workspace_id:u.searchParams.get("workspace_id"),events});
  }
  if(path==="/state"&&req.method==="GET")return scope.role==="guest"?bad("Forbidden",403):json(this.snapshot(scope.role,scope.h));
  if(path==="/ticket"&&req.method==="GET")return scope.role==="guest"?json(this.snapshot("guest",scope.h)):bad("Forbidden",403);
  if(path!=="/command"||req.method!=="POST")return bad("Not found",404);
  let b;try{b=await readBody(req)}catch{return bad("Invalid JSON or request size")}
  if(!validCommand(b))return bad("Invalid command or operation key");
  if(!legacy&&!throttle(this,scope.role==="guest"?"guest_command":"employee_command",scope.role==="guest"?LIMITS.guestCommands:LIMITS.staffCommands))return limited();
  const fingerprint=JSON.stringify(b);
  const result=this.ctx.storage.transactionSync(()=>{
   if(!legacy&&!this.access.validScope(scope))return {error:"Session ended",status:403};
   const prior=this.one("SELECT * FROM ql_operation WHERE key=?",b.key);
   if(prior)return prior.actor===scope.h&&prior.fingerprint===fingerprint?{...JSON.parse(prior.response),replayed:true}:{error:"Operation key conflict",status:409};
   if(this.meta().revision>=LIMITS.optionalEvents&&!["call","start","complete","cancel","no_show"].includes(b.action))return {error:"History limit approaching. Export history and finish existing tickets.",status:409};
   const r=this.command(scope,b);if(r.error)return r;
   this.sql.exec("INSERT INTO ql_operation VALUES (?,?,?,?)",b.key,scope.h,fingerprint,JSON.stringify(r));return r;
  });
  if(result.error)return bad(result.error,result.status??409);
  if(!result.replayed)this.broadcast();return json(result);
 }
 finishDrain(id,at){if(id&&this.one("SELECT draining FROM ql_counter WHERE id=?",id)?.draining&&!this.one("SELECT number FROM ql_ticket WHERE counter_id=? AND status IN ('CALLED','IN_SERVICE')",id)){this.sql.exec("UPDATE ql_counter SET enabled=0,draining=0 WHERE id=?",id);this.advance("COUNTER_OPEN","system",null,id,null,null,at)}}
 command(scope,b){
  const {role,h}=scope;const fail=(error,status=409)=>({error,status}),now=new Date().toISOString();
  const service=id=>this.one("SELECT * FROM ql_service WHERE id=?",id);
  const counter=id=>this.counters().find(c=>c.id===id);
  const t=b.ticket?this.one("SELECT * FROM ql_ticket WHERE number=?",b.ticket):null;
  const manager=role==="manager",employee=manager||role==="staff";
  if(role==="guest"){
   if(b.action!=="cancel"||!t||t.guest_hash!==h)return fail("Forbidden",403);
   if(!["WAITING","CALLED"].includes(t.status))return fail("Too late to cancel");
   this.sql.exec("UPDATE ql_ticket SET status='CANCELLED',ended_at=? WHERE number=?",now,t.number);this.advance("CANCEL",role,t.number,t.counter_id,t.service_id,null,now);this.finishDrain(t.counter_id,now);return {ok:true};
  }
  if(!employee)return fail("Forbidden",403);
  if(b.action==="issue"){
   const s=service(b.service_id);if(!s||!this.available(s.id))return fail("Queue closed for this service");
   if(this.one("SELECT count(*) n FROM ql_ticket WHERE status IN ('WAITING','CALLED','IN_SERVICE')").n>=200)return fail("Queue capacity reached");
   this.sql.exec("INSERT INTO ql_ticket(service_id,initial_service_id,queue_order,status,joined_at,source) VALUES (?,?,?,'WAITING',?,'WALK_IN')",s.id,s.id,this.meta().revision+1,now);
   const n=this.one("SELECT last_insert_rowid() n").n;this.advance("JOIN",role,n,null,s.id,JSON.stringify({source:"WALK_IN"}),now);return {ok:true,ticket:n};
  }
  if(b.action==="call"){
   const c=counter(b.counter_id);if(!c?.enabled||c.draining)return fail("Counter closed or finishing current ticket");
   if(this.one("SELECT number FROM ql_ticket WHERE counter_id=? AND status IN ('CALLED','IN_SERVICE')",c.id))return fail("Counter busy");
   const next=this.rows("SELECT number,service_id FROM ql_ticket WHERE status='WAITING' ORDER BY queue_order,number LIMIT 200").find(x=>c.service_ids.includes(x.service_id));
   if(!next)return fail("No compatible waiting tickets");
   this.sql.exec("UPDATE ql_ticket SET status='CALLED',counter_id=?,called_at=? WHERE number=?",c.id,now,next.number);this.advance("CALL",role,next.number,c.id,next.service_id,null,now);return {ok:true,ticket:next.number};
  }
  if(b.action==="recall"){
   if(!t||t.status!=="CALLED")return fail("Only called tickets can be recalled");
   this.sql.exec("UPDATE ql_ticket SET called_at=? WHERE number=?",now,t.number);
   this.advance("RECALL",role,t.number,t.counter_id,t.service_id,null,now);return {ok:true,ticket:t.number};
  }
  if(b.action==="requeue"||b.action==="transfer"){
   if(!t||!["WAITING","CALLED"].includes(t.status))return fail("Only waiting or called tickets can be moved");
   if(b.action==="requeue"&&t.status!=="CALLED")return fail("Only called tickets can be requeued");
   const dest=b.action==="transfer"?b.service_id:t.service_id;
   if(b.action==="transfer"&&(!Number.isInteger(dest)||dest===t.service_id||!service(dest)?.enabled||!this.counters().some(c=>c.enabled&&!c.draining&&c.service_ids.includes(dest))))return fail("Choose another available service");
   const detail=JSON.stringify({from_service:t.service_id,to_service:dest,from_status:t.status,queue_order:this.meta().revision+1});
   this.sql.exec("UPDATE ql_ticket SET service_id=?,status='WAITING',counter_id=NULL,called_at=NULL,queue_order=? WHERE number=?",dest,this.meta().revision+1,t.number);
   this.advance(b.action.toUpperCase(),role,t.number,t.counter_id,dest,detail,now);this.finishDrain(t.counter_id,now);return {ok:true,ticket:t.number};
  }
  if(b.action==="counter_drain"){
   const c=counter(b.id);if(!c||typeof b.enabled!=="boolean")return fail("Invalid counter",400);
   if(!c.enabled&&!c.on_break)return fail("Counter closed by manager");
   const active=!!this.one("SELECT number FROM ql_ticket WHERE counter_id=? AND status IN ('CALLED','IN_SERVICE')",c.id);
   this.sql.exec("UPDATE ql_counter SET enabled=?,draining=?,on_break=? WHERE id=?",b.enabled?1:Number(active),b.enabled?0:Number(active),b.enabled?0:1,c.id);
   this.advance("COUNTER_DRAIN",role,null,c.id,null,null,now);return {ok:true};
  }
  const transitions={start:["CALLED","IN_SERVICE","started_at"],complete:["IN_SERVICE","COMPLETED","ended_at"],no_show:["CALLED","NO_SHOW","ended_at"]};
  if(Object.hasOwn(transitions,b.action)){
   const [from,to,field]=transitions[b.action];if(!t||t.status!==from)return fail("Invalid ticket transition");
   this.sql.exec("UPDATE ql_ticket SET status=?, "+field+"=? WHERE number=?",to,now,t.number);this.advance(b.action.toUpperCase(),role,t.number,t.counter_id,t.service_id,null,now);if(to!=="IN_SERVICE")this.finishDrain(t.counter_id,now);return {ok:true};
  }
  if(b.action==="cancel"){
   if(!t||!["WAITING","CALLED"].includes(t.status))return fail("Invalid ticket transition");
   this.sql.exec("UPDATE ql_ticket SET status='CANCELLED',ended_at=? WHERE number=?",now,t.number);this.advance("CANCEL",role,t.number,t.counter_id,t.service_id,null,now);this.finishDrain(t.counter_id,now);return {ok:true};
  }
  if(!manager)return fail("Manager access required",403);
  if(b.action==="intake"){
   if(typeof b.accepting!=="boolean")return fail("Invalid value",400);
   this.sql.exec("UPDATE ql_workspace SET accepting=? WHERE id=1",Number(b.accepting));this.advance("INTAKE",role,null,null,null,String(b.accepting));return {ok:true};
  }
  if(b.action==="service_intake"){
   if(!service(b.id)||typeof b.enabled!=="boolean")return fail("Invalid service",400);
   this.sql.exec("UPDATE ql_service SET enabled=? WHERE id=?",Number(b.enabled),b.id);this.advance("SERVICE_INTAKE",role,null,null,b.id);return {ok:true};
  }
  if(b.action==="service"){
   const name=clean(b.name);if(!name||!Number.isInteger(b.minutes)||b.minutes<1||b.minutes>120||!Number.isInteger(b.target)||b.target<1||b.target>240)return fail("Invalid service settings",400);
   if(b.id){if(!service(b.id))return fail("Service missing",404);this.sql.exec("UPDATE ql_service SET name=?,minutes=?,target=? WHERE id=?",name,b.minutes,b.target,b.id)}
   else{if(this.services().length>=12)return fail("Service limit reached");this.sql.exec("INSERT INTO ql_service(name,minutes,target) VALUES (?,?,?)",name,b.minutes,b.target)}
   this.advance("SERVICE_CONFIG",role,null,null,b.id??this.one("SELECT last_insert_rowid() n").n);return {ok:true};
  }
  if(b.action==="counter"){
   const name=clean(b.name),ids=b.service_ids;
   if(!name||!Array.isArray(ids)||!ids.length||ids.length>12||ids.some(id=>!Number.isInteger(id)||!service(id)))return fail("Pick valid counter services",400);
   if(b.id){if(!counter(b.id))return fail("Counter missing",404);if(this.one("SELECT number FROM ql_ticket WHERE counter_id=? AND status IN ('CALLED','IN_SERVICE')",b.id))return fail("Finish active ticket before editing");
    this.sql.exec("UPDATE ql_counter SET name=?,service_ids=? WHERE id=?",name,JSON.stringify([...new Set(ids)]),b.id);
   }else{if(this.counters().length>=12)return fail("Counter limit reached");this.sql.exec("INSERT INTO ql_counter(name,service_ids) VALUES (?,?)",name,JSON.stringify([...new Set(ids)]))}
   this.advance("COUNTER_CONFIG",role);return {ok:true};
  }
  if(b.action==="counter_open"){
   const c=counter(b.id);if(!c||typeof b.enabled!=="boolean")return fail("Invalid counter",400);
   if(!b.enabled&&this.one("SELECT number FROM ql_ticket WHERE counter_id=? AND status IN ('CALLED','IN_SERVICE')",c.id))return fail("Finish active ticket before closing");
   this.sql.exec("UPDATE ql_counter SET enabled=?,draining=0,on_break=0 WHERE id=?",Number(b.enabled),c.id);this.advance("COUNTER_OPEN",role,null,c.id,null,String(b.enabled));return {ok:true};
  }
  return fail("Unknown action",400);
 }
 async alarm(){if(!this.meta())return;this.access.sweep();this.access.closeRevoked();for(const ws of this.ctx.getWebSockets()){try{if(Date.now()-(ws.deserializeAttachment()?.opened??Date.now())>8*3600000)ws.close(1008,"Connection lifetime ended")}catch{}}if(this.ctx.getWebSockets().length)await this.ctx.storage.setAlarm(Date.now()+15*60000)}
 webSocketMessage(ws){ws.close(1008,"Read-only stream")}
 webSocketClose(ws,code,reason){try{if(ws.readyState!==3)ws.close(code,reason)}catch{}}
 webSocketError(ws){try{ws.close(1011,"Socket error")}catch{}}
}



