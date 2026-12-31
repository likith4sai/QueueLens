import assert from "node:assert/strict";import {openRuntime} from "./runtime.mjs";import {fetchSnapshot,analyze} from "../src/analytics.mjs";
const mf=openRuntime(),base="http://localhost/api/";
const tok=()=>crypto.randomUUID()+crypto.randomUUID();
async function request(path,{auth,body,method=body?"POST":"GET"}={}){const r=await mf.dispatchFetch(base+path,{method,headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
try{
 const w=(await request("workspaces",{body:{preset:"bank",name:"Analytics QA"}})).data,p="w/"+w.id+"/",g=tok();
 const initial=await request(p+"events",{auth:w.manager});assert.equal(initial.status,200);assert.equal(initial.data.until,1);assert.equal(initial.data.events[0].type,"CONFIG_SNAPSHOT");
 const command=(action,fields={},auth=w.staff)=>request(p+"command",{auth,body:{action,...fields,key:crypto.randomUUID()}});
 const joined=await request(p+"join",{auth:g,body:{service_id:1}});assert.equal(joined.status,201);
 assert.equal((await request(p+"events",{auth:g})).status,403);assert.equal((await request(p+"events",{auth:w.staff})).status,403);assert.equal((await request(p+"events")).status,403);
 const w2=(await request("workspaces",{body:{preset:"food"}})).data;assert.equal((await request("w/"+w2.id+"/events",{auth:w.manager})).status,403);
 const ticket=joined.data.ticket.number;assert.equal((await command("call",{counter_id:1})).status,200);assert.equal((await command("start",{ticket})).status,200);assert.equal((await command("complete",{ticket})).status,200);
 // Change configuration after label: historical features must remain unchanged.
 assert.equal((await command("service",{id:1,name:"General changed",minutes:19,target:30},w.manager)).status,200);
 const s=await fetchSnapshot(async(after,until)=>(await request(p+"events?after="+after+(until===null?"":"&until="+until),{auth:w.manager})).data);
 const r=analyze(s);assert.equal(r.summary.arrivals,1);assert.equal(r.summary.completed,1);assert.equal(r.ml.length,1);assert.equal(r.ml[0].workspace_id,w.id);assert.equal(r.ml[0].configured_service_minutes,5);assert.equal(r.ml[0].target_wait_minutes,15);
 assert.ok(s.events.every(e=>e.schema_version===2));assert.ok(!JSON.stringify(s).includes(w.manager));assert.ok(!JSON.stringify(s).includes(g));
 await command("issue",{service_id:2});
 const frozen=await request(p+"events?after=0&until="+s.until,{auth:w.manager});assert.equal(frozen.data.until,s.until);assert.equal(frozen.data.events.length,s.events.length);
 const latest=await request(p+"events",{auth:w.manager});assert.equal(latest.data.until,s.until+1);assert.equal((await request(p+"events?after=99999",{auth:w.manager})).status,400);
 console.log("PASS: real Worker configuration capture, manager-only snapshot export, lifecycle replay, frozen revision, credential exclusion and point-in-time historical features.");
}finally{await mf.dispose()}


