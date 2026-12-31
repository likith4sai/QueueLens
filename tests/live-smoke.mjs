/* Explicit live, disposable synthetic-workspace test. No secrets printed.
   Usage: QL_LIVE_ORIGIN + QL_TEST_CREATION_CODE in the caller's private environment.
   One lifetime pilot registration is consumed even if workspace deletion succeeds. */
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {existsSync,mkdirSync,readFileSync,writeFileSync,unlinkSync} from "node:fs";
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const valid=s=>typeof s==="string"&&s.length===72&&uuid(s.slice(0,36))&&uuid(s.slice(36));
const NAME="Synthetic release smoke";
const recoveryFile=new URL("../.wrangler/live-smoke-recovery.json",import.meta.url);
const jar=role=>({role,cookie:""});
function capture(headers,client){
 if(!client)return undefined;
 const prefix="ql_"+client.role+"=";
 const matches=headers.getSetCookie().filter(c=>c.startsWith(prefix));
 if(matches.length>1){client.cookie="";return undefined;}
 const set=matches[0];
 if(set!==undefined)client.cookie=set.split(";")[0];
 return set;
}
function sessionFlags(r,client,id){
 assert.ok(valid(client.cookie.slice(("ql_"+client.role+"=").length)),"Missing or malformed "+client.role+" session cookie");
 assert.ok(r.set?.includes("; HttpOnly"),"Missing HttpOnly");
 assert.ok(r.set?.includes("; Secure"),"Missing Secure");
 assert.ok(r.set?.includes("; SameSite=Strict"),"Missing SameSite=Strict");
 assert.ok(r.set?.includes("; Path=/api/w/"+id+"/;"),"Wrong workspace cookie scope");
}
function recoveryValid(record,base){
 return record?.base===base&&uuid(record.id)&&typeof record.recoveryCode==="string"&&
 record.recoveryCode.startsWith("QLO."+record.id+".")&&valid(record.recoveryCode.slice(41));
}
function requester(base,send=fetch){
 return async function request(path,{client,role,body,origin=base}={}){
  const r=await send(base+"/api/"+path,{method:body===undefined?"GET":"POST",redirect:"error",headers:{Origin:origin,"X-QL-Session":"1",...(role?{"X-QL-Role":role}:{}),...(client?.cookie?{Cookie:client.cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  let data;try{data=await r.json()}catch{throw Error("Non-JSON API response (HTTP "+r.status+")")}
  const set=capture(r.headers,client);
  return {status:r.status,data,set};
 };
}
const safeErrors=new Set(["Origin not allowed","Pilot creation code required","QueueLens API disabled","HTTPS required","Forbidden","Invalid request","Invalid JSON or request size","Initialization failed","Unexpected server error","Pilot workspace limit reached. Contact the operator.","Manager access required","Session ended","Invalid or expired access code","Workspace not found","Guest access required","Staff access required","Rate limit reached. Try again shortly."]);
function ok(r,status=200){const reason=safeErrors.has(r.data?.error)?r.data.error:"unclassified response";assert.equal(r.status,status,"Unexpected HTTP status: "+reason);return r.data}
async function cleanup(request,record,owner){
 const p="w/"+record.id+"/";
 const view=await request(p+"public");
 if(view.status===404)return;
 assert.ok(ok(view).name===NAME,"Refusing cleanup of a non-smoke workspace");
 const remove=()=>request(p+"access",{client:owner,role:"manager",body:{action:"workspace_delete",confirm:"DELETE"}});
 let deleted=await remove();
 if(deleted.status===403||deleted.status===401){
  // Authenticate through the normal owner recovery route, never bypass authorization.
  owner.cookie="";
  const login=await request(p+"access",{client:owner,role:"manager",body:{action:"login",role:"manager",code:record.recoveryCode}});
  ok(login);sessionFlags(login,owner,record.id);
  deleted=await remove();
 }
 ok(deleted);assert.equal((await request(p+"public")).status,404,"Deleted workspace must be unavailable");
}
async function selfTest(){
 const {openRuntime}=await import("./runtime.mjs");
 const base="https://queuelens.test",code=crypto.randomUUID()+crypto.randomUUID();
 const mf=openRuntime({legacy:false,pilotCode:code,persistence:".wrangler/live-correction-"+crypto.randomUUID()});
 try{
  // Exercise the original failure with a synthetic unrelated first cookie, not a claim about Cloudflare.
  const send=async(url,options)=>{
   const r=await mf.dispatchFetch(url,options),headers=new Headers();
   headers.append("Set-Cookie","unrelated=synthetic; Path=/; Secure");
   for(const c of r.headers.getSetCookie())headers.append("Set-Cookie",c);
   if(!r.headers.getSetCookie().length)headers.delete("Set-Cookie");
   return {status:r.status,headers,json:()=>r.json()};
  };
  const request=requester(base,send),owner=jar("manager"),guest=jar("guest");
  const created=await request("workspaces",{client:owner,body:{preset:"food",name:NAME,creation_code:code}});
  const {id,recoveryCode}=ok(created,201),record={base,id,recoveryCode};
  assert.ok(recoveryValid(record,base),"Malformed recovery record");
  sessionFlags(created,owner,id);
  const p="w/"+id+"/";
  const badOwner={role:"manager",cookie:new Headers([["Set-Cookie","unrelated=synthetic; Path=/"],["Set-Cookie",created.set]]).get("Set-Cookie").split(";")[0]};
  const denied=await request(p+"access",{client:badOwner,role:"manager",body:{action:"workspace_delete",confirm:"DELETE"}});
  assert.equal(denied.status,403);assert.equal(denied.data.error,"Manager access required");
  assert.equal((await request(p+"state",{client:owner,role:"manager"})).status,200);
  const started=await request(p+"access",{client:guest,role:"guest",body:{action:"guest_start"}});
  ok(started,201);sessionFlags(started,guest,id);
  assert.equal((await request(p+"access",{client:guest,role:"manager",body:{action:"workspace_delete",confirm:"DELETE"}})).status,403);
  // A lost manager session must recover through the legitimate owner code before deletion.
  await cleanup(request,record,badOwner);
  assert.equal((await request(p+"public")).status,404);
  console.log("PASS local Worker: reproduced old cookie handling 403, selected role cookies, denied guest deletion, recovered owner session and verified deletion.");
 }finally{await mf.dispose()}
}
async function live(){
 const target=new URL(process.env.QL_LIVE_ORIGIN||"https://invalid.invalid");
 assert.equal(target.protocol,"https:");
 assert.match(target.hostname,/^queuelens-pilot\.[a-z0-9-]+\.workers\.dev$/);
 assert.equal(target.pathname,"/");assert.equal(target.search,"");assert.equal(target.hash,"");
 const base=target.origin,code=process.env.QL_TEST_CREATION_CODE,request=requester(base);
 const owner=jar("manager"),guest=jar("guest");let id,browser,record,primary,cleanupFailure;
 if(process.argv.includes("--cleanup-only")){
  assert.ok(existsSync(recoveryFile),"No saved synthetic workspace recovery record");
  try{record=JSON.parse(readFileSync(recoveryFile,"utf8"))}catch{throw Error("Unreadable private recovery record")};assert.ok(recoveryValid(record,base),"Invalid recovery record or origin mismatch");
  await cleanup(request,record,owner);unlinkSync(recoveryFile);
  console.log("PASS saved synthetic workspace absent; recovery file removed. No new registration.");
  return;
 }
 assert.ok(!existsSync(recoveryFile),"Pending synthetic workspace cleanup. Run npm run test:live -- --cleanup-only first.");
 assert.ok(valid(code),"Supply private creation code in QL_TEST_CREATION_CODE; do not print it");
 let stage="preflight";
try{
 const page=await fetch(base,{redirect:"error",signal:AbortSignal.timeout(20000)});assert.equal(page.status,200);assert.match(page.headers.get("Content-Security-Policy")||"",/frame-ancestors 'none'/);
 assert.equal(ok(await request("health")).mode,"pilot");
 assert.equal((await request("workspaces",{body:{preset:"food"}})).status,403);
 assert.equal((await request("w/"+crypto.randomUUID()+"/public")).status,404);
 stage="workspace creation";
 mkdirSync(new URL("../.wrangler/",import.meta.url),{recursive:true});
 const created=await request("workspaces",{client:owner,body:{preset:"food",name:NAME,creation_code:code}});
 const result=ok(created,201);id=result.id;record={base,id,recoveryCode:result.recoveryCode};
 assert.ok(recoveryValid(record,base),"Malformed owner recovery information");
 // Private, gitignored, temporary; preserve only until verified cleanup.
 writeFileSync(recoveryFile,JSON.stringify(record),{flag:"wx",mode:0o600});
 stage="manager cookie and authenticated state";
 sessionFlags(created,owner,id);
 ok(await request("w/"+id+"/state",{role:"manager",client:owner}));stage="guest and role checks";
 const p="w/"+id+"/";assert.equal((await request(p+"events")).status,403);
 assert.equal((await request(p+"access",{role:"guest",body:{action:"guest_start"},origin:"https://example.invalid"})).status,403);
 const started=await request(p+"access",{client:guest,role:"guest",body:{action:"guest_start"}});ok(started,201);sessionFlags(started,guest,id);
 const joined=ok(await request(p+"join",{client:guest,role:"guest",body:{service_id:1}}),201);
 const ticket=joined.ticket.number;
 stage="browser and guest WebSocket";browser=await chromium.launch({headless:true,...(process.env.QL_CHROME?{executablePath:process.env.QL_CHROME}:{})});
 const ctx=await browser.newContext(),tab=await ctx.newPage();
 const [name,...value]=guest.cookie.split("=");await ctx.addCookies([{name,value:value.join("="),domain:target.hostname,path:"/api/w/"+id+"/",secure:true,httpOnly:true,sameSite:"Strict"}]);
 await tab.goto(base+"/?demo=1"); // no extra application queue clients
 await tab.evaluate(id=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("WebSocket timeout")),15000);window.liveTestSocket=new WebSocket("wss://"+location.host+"/api/w/"+id+"/ws?role=guest",["queuelens"]);window.liveTestUpdates=[];window.liveTestSocket.onmessage=e=>{window.liveTestUpdates.push(JSON.parse(e.data));clearTimeout(timer);resolve()};window.liveTestSocket.onerror=()=>{clearTimeout(timer);reject(Error("WebSocket failed"))}}),id);
 const cmd=(action,fields)=>request(p+"command",{role:"manager",client:owner,body:{action,...fields,key:crypto.randomUUID()}});
 stage="manager call and completion";const start=Date.now();ok(await cmd("call",{counter_id:1}));await tab.waitForFunction(()=>window.liveTestUpdates.some(x=>x.ticket?.status==="CALLED"),null,{timeout:15000});
 console.log("Live HTTPS WebSocket call observed within "+(Date.now()-start)+" ms (one end-to-end observation, not p95).");
 ok(await cmd("start",{ticket}));ok(await cmd("complete",{ticket}));await tab.waitForFunction(()=>window.liveTestUpdates.some(x=>x.ticket?.status==="COMPLETED"),null,{timeout:15000});
 const terminal=ok(await request(p+"ticket",{role:"guest",client:guest}));assert.equal(terminal.ticket.status,"COMPLETED");
 stage="operational event provenance";const events=ok(await request(p+"events",{role:"manager",client:owner}));assert.equal(events.dataset_kind,"PILOT_OPERATIONAL");
 console.log("PASS live HTTPS header, private creation, cookie flags, workspace refusal, origin, role access, guest/staff lifecycle, WebSocket and provenance checks.");
}catch(error){primary=error;console.error("FAIL live stage: "+stage+": "+error.message)}
finally{
 if(browser)try{await browser.close()}catch(error){primary??=error;console.error("Browser close failed")}
 if(record&&recoveryValid(record,base)){
  try{
   await cleanup(request,record,owner);
   if(existsSync(recoveryFile))unlinkSync(recoveryFile);
   console.log("Disposable synthetic workspace logically deleted (allocation remains consumed).");
  }catch(error){cleanupFailure=error;console.error("FAIL cleanup: "+error.message+". Workspace "+id+". Private recovery record may remain in .wrangler/live-smoke-recovery.json; do not share it.");}
 }
}
if(primary||cleanupFailure)process.exitCode=1;
}
if(process.argv.includes("--self-test"))await selfTest();else await live();
