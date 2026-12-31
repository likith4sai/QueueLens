import assert from "node:assert/strict";
import {openRuntime} from "./runtime.mjs";
import {analyze,fetchSnapshot} from "../src/analytics.mjs";
const mf=openRuntime({legacy:false,persistence:".wrangler/phase5c-api"}),origin="https://queuelens.test";
const client=()=>({cookie:""});
async function api(path,role,c,b){
 const r=await mf.dispatchFetch(origin+"/api/"+path,{method:b?"POST":"GET",headers:{Origin:origin,"X-QL-Session":"1",...(role?{"X-QL-Role":role}:{}),...(c?.cookie?{Cookie:c.cookie}:{}),...(b?{"Content-Type":"application/json"}:{})},...(b?{body:JSON.stringify(b)}:{})});
 if(r.headers.get("Set-Cookie")&&c)c.cookie=r.headers.get("Set-Cookie").split(";")[0];
 return {status:r.status,data:await r.json()};
}
const ok=(r,status=200)=>{assert.equal(r.status,status,JSON.stringify(r.data));return r.data};
const owner=client(),staff=client(),g=client();
try{
 const w=ok(await api("workspaces",null,owner,{preset:"food",name:"5C workflow"}),201),p="w/"+w.id+"/";
 const act=(role,c,body)=>api(p+"access",role,c,body);
 const invite=ok(await act("manager",owner,{action:"invite",name:"Counter staff"}),201);
 ok(await act("staff",staff,{action:"login",role:"staff",code:invite.code}));
 const cmd=(action,fields={},key=crypto.randomUUID(),role="staff",c=staff)=>api(p+"command",role,c,{action,...fields,key});
 const state=async()=>ok(await api(p+"state","manager",owner));
 const join=async service=>{ok(await act("guest",g,{action:"guest_start"}),201);return ok(await api(p+"join","guest",g,{service_id:service}),201)};
 const j=await join(1);assert.equal(j.ticket.number,1);
 ok(await cmd("issue",{service_id:1}));ok(await cmd("issue",{service_id:2}));
 assert.equal(ok(await cmd("call",{counter_id:1})).ticket,1);
 ok(await cmd("recall",{ticket:1}));
 assert.equal((await cmd("service_intake",{id:2,enabled:false})).status,403);
 ok(await cmd("requeue",{ticket:1}));
 assert.equal(ok(await api(p+"ticket","guest",g)).ahead,1);
 assert.equal(ok(await cmd("call",{counter_id:1})).ticket,2);
 const key=crypto.randomUUID();ok(await cmd("transfer",{ticket:1,service_id:2},key));assert.equal(ok(await cmd("transfer",{ticket:1,service_id:2},key)).replayed,true);
 const moved=ok(await api(p+"ticket","guest",g));assert.equal(moved.ticket.number,1);assert.equal(moved.ticket.service_id,2);assert.equal(moved.ahead,1);
 assert.equal(ok(await api(p+"join","guest",g,{service_id:1})).ticket.number,1,"old admission retry still resolves after transfer");
 assert.equal((await cmd("transfer",{ticket:2,service_id:99})).status,409);
 ok(await cmd("start",{ticket:2}));assert.equal((await cmd("transfer",{ticket:2,service_id:2})).status,409);
 ok(await cmd("counter_drain",{id:1,enabled:false}));assert.equal((await state()).counters[0].draining,1);
 assert.equal((await cmd("call",{counter_id:1})).status,409);
 ok(await cmd("complete",{ticket:2}));assert.equal((await state()).counters[0].enabled,false);assert.equal((await state()).counters[0].draining,0);assert.equal((await state()).counters[0].on_break,1);ok(await cmd("counter_drain",{id:1,enabled:true}));ok(await cmd("counter_open",{id:1,enabled:false},crypto.randomUUID(),"manager",owner));assert.equal((await cmd("counter_drain",{id:1,enabled:true})).status,409);
 assert.equal(ok(await cmd("call",{counter_id:2})).ticket,3);
 ok(await cmd("no_show",{ticket:3}));assert.equal(ok(await cmd("call",{counter_id:2})).ticket,1);
 ok(await cmd("start",{ticket:1}));ok(await cmd("complete",{ticket:1}));
 ok(await cmd("service_intake",{id:2,enabled:false},crypto.randomUUID(),"manager",owner));
 assert.equal((await cmd("issue",{service_id:2})).status,409);
 assert.equal((await state()).services[1].enabled,false);
 const snap=await fetchSnapshot(async(after,until)=>ok(await api(p+"events?after="+after+(until===null?"":"&until="+until),"manager",owner)));
 const a=analyze(snap,{days:1});assert.equal(a.summary.arrivals,3);assert.equal(a.summary.completed,2);assert.equal(a.summary.no_show,1);assert.equal(a.ml.length,1);assert.equal(a.quality.ml_excluded_exceptions,1);
 assert.equal(a.byService.find(x=>x.service_id===1).arrivals,2);assert.equal(a.byService.find(x=>x.service_id===2).completed,1);
 assert.deepEqual(a.events.filter(e=>["RECALL","REQUEUE","TRANSFER"].includes(e.type)).map(e=>e.type),["RECALL","REQUEUE","TRANSFER"]);
 console.log("PASS: normal cookie role isolation, recall/requeue FIFO, transfer/retry, guest identity/position, protected serving, drain/auto-close, service pause, event replay and label exclusion.");
}finally{await mf.dispose()}
