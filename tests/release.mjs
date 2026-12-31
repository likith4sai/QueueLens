import assert from "node:assert/strict";
import {openRuntime} from "./runtime.mjs";
import {fetchSnapshot,analyze} from "../src/analytics.mjs";
const code=crypto.randomUUID()+crypto.randomUUID(),base="https://queuelens.test",mf=openRuntime({legacy:false,pilotCode:code,assets:true,source:"tests/release-fixture.mjs",persistence:".wrangler/release-"+crypto.randomUUID()});
const sockets=[];const jar=()=>({cookie:""});
async function request(path,{client=jar(),role,body,origin=base,headers={},method=body===undefined?"GET":"POST"}={}){
 const r=await mf.dispatchFetch(base+"/api/"+path,{method,headers:{Origin:origin,"X-QL-Session":"1",...(role?{"X-QL-Role":role}:{}),...(client.cookie?{Cookie:client.cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const c=r.headers.get("Set-Cookie");if(c)client.cookie=c.split(";")[0];return {status:r.status,data:await r.json(),headers:r.headers};
}
const ok=(r,n=200)=>{assert.equal(r.status,n,JSON.stringify(r.data));return r.data};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=10000){const start=performance.now();while(!fn()){if(performance.now()-start>ms)throw Error("Timed out waiting for realtime update");await delay(10)}}
const fixture=async(id,body)=>(await mf.dispatchFetch(base+"/__fixture/"+id,{method:"POST",body:JSON.stringify(body)})).json();
async function create(client){return ok(await request("workspaces",{client,body:{preset:"food",creation_code:code}}),201)}
async function start(p,client){return ok(await request(p+"access",{client,role:"guest",body:{action:"guest_start"}}),201)}
async function join(p,client){return ok(await request(p+"join",{client,role:"guest",body:{service_id:1}}),201)}
async function socket(p,role,client){const r=await mf.dispatchFetch(base+"/api/"+p+"ws"+(role?"?role="+role:""),{headers:{Origin:base,Upgrade:"websocket","Sec-WebSocket-Protocol":"queuelens",...(client?.cookie?{Cookie:client.cookie}:{})}});if(r.status!==101)return {status:r.status};const ws=r.webSocket,updates=new Map();ws.addEventListener("message",e=>{try{const d=JSON.parse(e.data);updates.set(d.revision,performance.now())}catch{}});ws.accept();sockets.push(ws);return {status:101,ws,updates}}
try{
 const health=ok(await request("health"));assert.equal(health.mode,"pilot");
 assert.equal((await mf.dispatchFetch("http://queuelens.test/api/health")).status,403);
 const asset=await mf.dispatchFetch(base+"/");assert.equal(asset.status,200);assert.match(asset.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);assert.equal(asset.headers.get("X-Frame-Options"),"DENY");
 assert.equal((await request("workspaces",{body:{preset:"food"}})).status,403);
 assert.equal((await request("workspaces",{body:{preset:"food",creation_code:code},origin:"https://foreign.test"})).status,403);
 assert.equal((await request("w/"+crypto.randomUUID()+"/public")).status,404);
 const owner=jar(),w=await create(owner),p="w/"+w.id+"/";
 const cmd=(action,fields={},client=owner,role="manager")=>request(p+"command",{client,role,body:{action,...fields,key:crypto.randomUUID()}});
 assert.equal((await cmd("call",{counter_id:[]})).status,400);
 assert.equal((await cmd("intake",{accepting:true,unexpected:"x"})).status,400);
 assert.equal((await request(p+"command",{role:"manager",client:owner,body:"x".repeat(17000)})).status,400);
 assert.equal((await request(p+"state",{role:"manager",headers:{Authorization:"Bearer "+w.recoveryCode.split(".")[2]}})).status,403);
 assert.equal((await request(p+"events")).status,403);
 const second=jar(),other=await create(second);assert.equal((await request("w/"+other.id+"/state",{client:owner,role:"manager"})).status,403);
 console.log("PASS pilot HTTPS, headers, invite-only creation, unknown workspace refusal, strict JSON/command limits, bearer and workspace isolation");
 // 34 authenticated guests plus 16 public displays. Distinct actors and connections.
 const guests=Array.from({length:34},jar);
 for(const g of guests){await start(p,g);await join(p,g)}
 const revision=ok(await request(p+"state",{role:"manager",client:owner})).revision;
 const connections=await Promise.all([...guests.map(g=>socket(p,"guest",g)),...Array.from({length:16},()=>socket(p,null,null))]);assert.ok(connections.every(c=>c.status===101));
 await until(()=>connections.every(c=>c.updates.has(revision)));
 assert.equal((await socket(p,null,null)).status,429);
 const samples=[];
 for(let n=0;n<5;n++){const at=performance.now();ok(await cmd("intake",{accepting:n%2===0}));const expected=revision+n+1;await until(()=>connections.every(c=>c.updates.has(expected)));samples.push(...connections.map(c=>c.updates.get(expected)-at))}
 samples.sort((a,b)=>a-b);const p95=samples[Math.ceil(samples.length*.95)-1];assert.ok(p95<2000,"local p95 target: "+p95);
 console.log("PASS 50 concurrent local sockets, 5 broadcasts, "+samples.length+" observations, p95 "+p95.toFixed(1)+" ms (short local smoke, not production load)");
 for(const ws of sockets)try{ws.close()}catch{}
 const guest=guests[0],ticket=ok(await request(p+"ticket",{role:"guest",client:guest})).ticket.number;
 const recovery=ok(await request(p+"access",{role:"guest",client:guest,body:{action:"guest_code"}})).code;
 ok(await cmd("cancel",{ticket},guest,"guest"));
 const snap=await fetchSnapshot((after,until)=>request(p+"events?after="+after+(until===null?"":"&until="+until),{role:"manager",client:owner}).then(ok));assert.equal(snap.dataset_kind,"PILOT_OPERATIONAL");assert.equal(analyze(snap).summary.cancelled,1);
 await fixture(w.id,{action:"expire",ticket});ok(await request(p+"public"));assert.equal((await request(p+"ticket",{role:"guest",client:guest})).status,403);
 assert.equal((await request(p+"access",{role:"guest",body:{action:"login",role:"guest",code:recovery}})).status,403);
 const retention=await fixture(w.id,{action:"inspect"});assert.equal(retention.guests,33);assert.equal(retention.linked,33);assert.ok(retention.events>0);
 // Exercise the boundary without generating thousands of dummy events. This fixture intentionally
 // changes only revision metadata; do not use its event stream for analytics.
 await fixture(w.id,{action:"near_limit"});assert.equal((await cmd("issue",{service_id:1})).status,409);assert.equal(ok(await request(p+"public")).services[0].available,false);
 const called=ok(await cmd("call",{counter_id:1}));ok(await cmd("start",{ticket:called.ticket}));ok(await cmd("complete",{ticket:called.ticket}));
 await fixture(w.id,{action:"rate",bucket:"guest_start",n:60});const retry=await request(p+"access",{role:"guest",body:{action:"guest_start"}});assert.equal(retry.status,429);assert.equal(retry.headers.get("Retry-After"),"60");
 assert.equal((await request(p+"access",{role:"manager",client:owner,body:{action:"workspace_delete",confirm:"no"}})).status,400);
 ok(await request(p+"access",{role:"manager",client:owner,body:{action:"workspace_delete",confirm:"DELETE"}}));assert.equal((await request(p+"public")).status,404);
 const cleared=await fixture(w.id,{action:"inspect"});assert.deepEqual(cleared,{guests:0,linked:0,events:0,operations:0,staff:0,sessions:0});
 console.log("PASS pilot provenance, credential retention/anonymization, history admission boundary with drain, throttle and deletion");
 for(let i=0;i<10;i++)await create(jar());assert.equal((await request("workspaces",{body:{preset:"food",creation_code:code}})).status,429);
 console.log("PASS durable 12-workspace creation cap including deleted workspaces");
}finally{for(const ws of sockets)try{ws.close()}catch{}await mf.dispose()}
