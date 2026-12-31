import assert from "node:assert/strict";import {openRuntime} from "./runtime.mjs";import {writeFileSync} from "node:fs";import {qrMatrix} from "../web/qr.mjs";
const base="http://localhost";let mf=openRuntime();
const token=()=>crypto.randomUUID()+crypto.randomUUID();
async function api(path,{auth,body,method=body?"POST":"GET"}={}){const r=await mf.dispatchFetch(base+"/api/"+path,{method,headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
async function ws(id,auth){const r=await mf.dispatchFetch(base+"/api/w/"+id+"/ws",{headers:{Upgrade:"websocket","Sec-WebSocket-Protocol":auth?"queuelens, ql-auth."+auth:"queuelens"}});assert.equal(r.status,101);const s=r.webSocket,seen=[];s.addEventListener("message",e=>seen.push(JSON.parse(e.data)));s.accept();return {s,seen}}
async function wait(fn){const t=Date.now();while(!fn()){if(Date.now()-t>5000)throw Error("WS timeout");await new Promise(r=>setTimeout(r,20))}}
let w,p,guest,a,b;
try{
 w=(await api("workspaces",{body:{preset:"food",name:"MVP Test"}})).data;p="w/"+w.id+"/";assert.ok(w.manager&&w.staff);
 const state=async()=> (await api(p+"state",{auth:w.manager})).data;
 const cmd=(action,fields={},auth=w.staff,key=crypto.randomUUID())=>api(p+"command",{auth,body:{action,...fields,key}});
 const service=(await state()).services[0].id;
 assert.equal((await cmd("service",{name:"Express",minutes:4,target:10})).status,403);
 assert.equal((await cmd("service",{name:"Express",minutes:4,target:10},w.manager)).status,200);
 const exp=(await state()).services.find(s=>s.name==="Express").id;
 assert.equal((await cmd("counter",{name:"Express counter",service_ids:[exp]},w.manager)).status,200);
 const counter=(await state()).counters.find(c=>c.name==="Express counter").id;
 guest=token();const g=(await api(p+"join",{auth:guest,body:{service_id:exp}}));assert.equal(g.status,201);const num=g.data.ticket.number;assert.equal(g.data.ahead,0);assert.equal(g.data.eta,0);
 assert.equal((await api(p+"join",{auth:guest,body:{service_id:exp}})).data.ticket.number,num);
 const guest2=token();const second=await api(p+"join",{auth:guest2,body:{service_id:exp}});assert.equal(second.data.ahead,1);
 a=await ws(w.id,guest);b=await ws(w.id,null);
 const key=crypto.randomUUID();
 const race=await Promise.all([cmd("call",{counter_id:counter},w.staff,key),cmd("call",{counter_id:counter})]);
 assert.equal(race.filter(x=>x.status===200).length,1);assert.equal(race.find(x=>x.status===200).data.ticket,num);
 assert.equal((await cmd("counter_open",{id:counter,enabled:false},w.manager)).status,409);
 await wait(()=>a.seen.at(-1)?.ticket?.status==="CALLED"&&b.seen.at(-1)?.active.some(t=>t.number===num));
 assert.equal(b.seen.at(-1).active[0].joined_at,undefined);assert.equal(a.seen.at(-1).active,undefined);
 assert.equal((await cmd("complete",{ticket:num})).status,409);
 assert.equal((await cmd("start",{ticket:num})).status,200);assert.equal((await cmd("complete",{ticket:num})).status,200);
 assert.equal((await api(p+"ticket",{auth:guest})).data.ticket.status,"COMPLETED");
 assert.equal((await cmd("call",{counter_id:counter})).data.ticket,second.data.ticket.number);
 assert.equal((await cmd("no_show",{ticket:second.data.ticket.number})).status,200);
 const walk=await cmd("issue",{service_id:service});assert.equal(walk.status,200);assert.equal((await cmd("cancel",{ticket:walk.data.ticket})).status,200);
 const guest3=token();const third=await api(p+"join",{auth:guest3,body:{service_id:service}});assert.equal((await cmd("cancel",{ticket:third.data.ticket.number},guest3)).status,200);
 assert.equal((await cmd("intake",{accepting:false},w.manager)).status,200);assert.equal((await api(p+"join",{auth:token(),body:{service_id:service}})).status,409);
 assert.equal((await cmd("intake",{accepting:true},w.manager)).status,200);
 assert.equal((await api(p+"state",{auth:guest})).status,403);const w2=(await api("workspaces",{body:{preset:"bank"}})).data;assert.equal((await api("w/"+w2.id+"/state",{auth:w.manager})).status,403);
 const final=await state();assert.equal(final.counts.COMPLETED,1);assert.equal(final.counts.NO_SHOW,1);assert.equal(final.counts.CANCELLED,2);assert.equal(final.active.length,0);
 console.log("PASS: service/counter setup, role isolation, compatible FIFO, concurrent assignment, full lifecycle, walk-in, self-cancellation, paused/resumed intake, scoped live updates.");
 a.s.close();b.s.close();a=b=null;await mf.dispose();mf=openRuntime();
 const persisted=await state();assert.equal(persisted.revision,final.revision);assert.deepEqual(persisted.counts,final.counts);console.log("PASS: durable persistence after restart, revision "+persisted.revision);
 const value="http://127.0.0.1:8771/?join="+w.id,m=qrMatrix(value);writeFileSync(new URL("../.qr-test.json",import.meta.url),JSON.stringify({value,m}));console.log("QR generated for decoding test");
}finally{try{a?.s.close();b?.s.close()}catch{}await mf.dispose()}

