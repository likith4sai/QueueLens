/* Explicit live, disposable synthetic-workspace test. No secrets printed.
   Usage: QL_LIVE_ORIGIN + QL_TEST_CREATION_CODE in the caller's private environment.
   One lifetime pilot registration is consumed even if workspace deletion succeeds. */
import assert from "node:assert/strict";
import {chromium} from "playwright";
const target=new URL(process.env.QL_LIVE_ORIGIN||"https://invalid.invalid");
assert.equal(target.protocol,"https:");
assert.match(target.hostname,/^queuelens-pilot\.[a-z0-9-]+\.workers\.dev$/);
assert.equal(target.pathname,"/");assert.equal(target.search,"");assert.equal(target.hash,"");
const base=target.origin,code=process.env.QL_TEST_CREATION_CODE;
assert.ok(/^[0-9a-f-]{72}$/.test(code||""),"Supply private creation code in QL_TEST_CREATION_CODE; do not print it");
const owner={cookie:""},guest={cookie:""};let id,browser;
async function request(path,{client,role,body,origin=base}={}){
 const r=await fetch(base+"/api/"+path,{method:body===undefined?"GET":"POST",redirect:"error",headers:{Origin:origin,"X-QL-Session":"1",...(role?{"X-QL-Role":role}:{}),...(client?.cookie?{Cookie:client.cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 const set=r.headers.get("Set-Cookie");if(set&&client)client.cookie=set.split(";")[0];
 return {status:r.status,data:await r.json(),set};
}
function ok(r,status=200){assert.equal(r.status,status,"Unexpected HTTP status");return r.data}
try{
 const page=await fetch(base,{redirect:"error",signal:AbortSignal.timeout(20000)});assert.equal(page.status,200);assert.match(page.headers.get("Content-Security-Policy")||"",/frame-ancestors 'none'/);
 assert.equal(ok(await request("health")).mode,"pilot");
 assert.equal((await request("workspaces",{body:{preset:"food"}})).status,403);
 assert.equal((await request("w/"+crypto.randomUUID()+"/public")).status,404);
 const created=await request("workspaces",{client:owner,body:{preset:"food",name:"Synthetic release smoke",creation_code:code}});
 id=ok(created,201).id;assert.ok(created.set?.includes("HttpOnly"),"Missing HttpOnly");assert.ok(created.set?.includes("Secure"),"Missing Secure");assert.ok(created.set?.includes("SameSite=Strict"),"Missing SameSite=Strict");
 const p="w/"+id+"/";assert.equal((await request(p+"events")).status,403);
 assert.equal((await request(p+"access",{role:"guest",body:{action:"guest_start"},origin:"https://example.invalid"})).status,403);
 ok(await request(p+"access",{client:guest,role:"guest",body:{action:"guest_start"}}),201);
 const joined=ok(await request(p+"join",{client:guest,role:"guest",body:{service_id:1}}),201);
 const ticket=joined.ticket.number;
 browser=await chromium.launch({headless:true,...(process.env.QL_CHROME?{executablePath:process.env.QL_CHROME}:{})});
 const ctx=await browser.newContext(),tab=await ctx.newPage();
 const [name,...value]=guest.cookie.split("=");await ctx.addCookies([{name,value:value.join("="),domain:target.hostname,path:"/api/w/"+id+"/",secure:true,httpOnly:true,sameSite:"Strict"}]);
 await tab.goto(base+"/?demo=1"); // no extra application queue clients
 await tab.evaluate(id=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("WebSocket timeout")),15000);window.liveTestSocket=new WebSocket("wss://"+location.host+"/api/w/"+id+"/ws?role=guest",["queuelens"]);window.liveTestUpdates=[];window.liveTestSocket.onmessage=e=>{window.liveTestUpdates.push(JSON.parse(e.data));clearTimeout(timer);resolve()};window.liveTestSocket.onerror=()=>{clearTimeout(timer);reject(Error("WebSocket failed"))}}),id);
 const cmd=(action,fields)=>request(p+"command",{role:"manager",client:owner,body:{action,...fields,key:crypto.randomUUID()}});
 const start=Date.now();ok(await cmd("call",{counter_id:1}));await tab.waitForFunction(()=>window.liveTestUpdates.some(x=>x.ticket?.status==="CALLED"),null,{timeout:15000});
 console.log("Live HTTPS WebSocket call observed within "+(Date.now()-start)+" ms (one end-to-end observation, not p95).");
 ok(await cmd("start",{ticket}));ok(await cmd("complete",{ticket}));await tab.waitForFunction(()=>window.liveTestUpdates.some(x=>x.ticket?.status==="COMPLETED"),null,{timeout:15000});
 const terminal=ok(await request(p+"ticket",{role:"guest",client:guest}));assert.equal(terminal.ticket.status,"COMPLETED");
 const events=ok(await request(p+"events",{role:"manager",client:owner}));assert.equal(events.dataset_kind,"PILOT_OPERATIONAL");
 console.log("PASS live HTTPS header, private creation, cookie flags, workspace refusal, origin, role access, guest/staff lifecycle, WebSocket and provenance checks.");
}finally{
 if(browser)await browser.close();
 if(id){const r=await request("w/"+id+"/access",{role:"manager",client:owner,body:{action:"workspace_delete",confirm:"DELETE"}});assert.equal(r.status,200,"Disposable workspace deletion failed; use owner UI to investigate");assert.equal((await request("w/"+id+"/public")).status,404);console.log("Disposable synthetic workspace logically deleted (allocation remains consumed).")}
}
