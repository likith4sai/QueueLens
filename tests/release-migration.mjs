import assert from "node:assert/strict";
import {openRuntime} from "./runtime.mjs";
import {fetchSnapshot,analyze} from "../src/analytics.mjs";
const old=process.argv[2];if(!old)throw Error("Supply extracted Phase 5E src/worker.mjs relative to QueueLens");
const persistence=".wrangler/phase6a-migration-"+crypto.randomUUID(),base="https://queuelens.test",owner={cookie:""},guest={cookie:""};
let mf=openRuntime({legacy:false,persistence,source:old});
async function api(path,{role,client,body}={}){
 const r=await mf.dispatchFetch(base+"/api/"+path,{method:body===undefined?"GET":"POST",headers:{Origin:base,"X-QL-Session":"1",...(role?{"X-QL-Role":role}:{}),...(client?.cookie?{Cookie:client.cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const c=r.headers.get("Set-Cookie");if(c&&client)client.cookie=c.split(";")[0];assert.ok(r.ok,await r.clone().text());return r.json();
}
try{
 const w=await api("workspaces",{client:owner,body:{preset:"bank",name:"Migration fixture"}}),p="w/"+w.id+"/";
 const cmd=(action,fields={},key=crypto.randomUUID())=>api(p+"command",{role:"manager",client:owner,body:{action,...fields,key}});
 await api(p+"access",{role:"guest",client:guest,body:{action:"guest_start"}});const joined=await api(p+"join",{role:"guest",client:guest,body:{service_id:1}});
 const code=(await api(p+"access",{role:"guest",client:guest,body:{action:"guest_code"}})).code;
 const key=crypto.randomUUID(),issued=await cmd("issue",{service_id:2},key);
 const read=()=>fetchSnapshot((after,until)=>api(p+"events?after="+after+(until===null?"":"&until="+until),{role:"manager",client:owner}));
 const before=await read();await mf.dispose();mf=openRuntime({legacy:false,persistence});
 const after=await read();assert.deepEqual(after.events,before.events);assert.equal(after.until,before.until);assert.equal((await api(p+"ticket",{role:"guest",client:guest})).ticket.number,joined.ticket.number);
 const recovered={cookie:""};await api(p+"access",{role:"guest",client:recovered,body:{action:"login",role:"guest",code}});assert.equal((await api(p+"ticket",{role:"guest",client:recovered})).ticket.number,joined.ticket.number);
 assert.equal((await cmd("issue",{service_id:2},key)).ticket,issued.ticket);assert.equal((await read()).until,before.until);
 const called=await cmd("call",{counter_id:1});await cmd("start",{ticket:called.ticket});await cmd("complete",{ticket:called.ticket});
 const newSnap=await read();assert.equal(analyze(newSnap).summary.completed,1);assert.equal(newSnap.until,before.until+3);
 await mf.dispose();mf=openRuntime({legacy:false,persistence});assert.deepEqual((await read()).events,newSnap.events);
 console.log("PASS exact Phase 5E stored SQLite migration: identical prior events, owner and guest sessions, recovery, idempotent command, new analytics, restart");
}finally{await mf.dispose()}
