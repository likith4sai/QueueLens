import assert from "node:assert/strict";
import {analyze,fetchSnapshot,csv,COLUMNS,normalizeEvents} from "../src/analytics.mjs";
const at=(hhmm)=>"2026-12-31T"+hhmm+":00.000Z";
const cfg=(minutes=5,open2=false,accepting=true)=>JSON.stringify({accepting,services:[{id:1,name:"Order pickup",minutes,target:5,enabled:1}],counters:[{id:1,name:"Counter A",service_ids:[1],enabled:1},{id:2,name:"Counter B",service_ids:[1],enabled:Number(open2)}]});
const e=(type,hhmm,ticket=null,counter=null,service=null,detail=null,actor="staff",version=2)=>({revision:0,type,actor,ticket,counter,service,at:at(hhmm),detail,schema_version:version});
const join=(h,n)=>e("JOIN",h,n,null,1,'{"source":"VIRTUAL"}',"guest");
const event=(type,h,n,c=1)=>e(type,h,n,c,1);
const events=[
 e("CONFIG_SNAPSHOT","10:00",null,null,null,cfg(),"system"),join("10:01",1),event("CALL","10:02",1),event("START","10:03",1),join("10:04",2),event("COMPLETE","10:07",1),event("CANCEL","10:08",2,null),
 e("SERVICE_CONFIG","10:09",null,null,1,cfg(12),"manager"),join("10:10",3),event("CALL","10:11",3),event("NO_SHOW","10:12",3),
 e("COUNTER_OPEN","10:15",null,2,null,cfg(12,true),"manager"),join("10:20",4),event("CALL","10:21",4),event("START","10:22",4)
].map((x,i)=>({...x,revision:i+1}));
const snapshot={dataset_kind:"LOCAL_DEMO",workspace_id:"fixture-workspace",until:events.length,as_of:at("10:30"),events};
const a=analyze(snapshot,{days:1});
assert.equal(a.summary.arrivals,4);assert.equal(a.summary.started,2);assert.equal(a.summary.completed,1);assert.equal(a.summary.cancelled,1);assert.equal(a.summary.no_show,1);assert.equal(a.summary.mean_wait_seconds,120);assert.equal(a.summary.p90_wait_seconds,120);assert.equal(a.summary.mean_service_seconds,240);assert.equal(a.summary.abandonment_proxy,0.5);assert.equal(a.summary.pending,0);
assert.equal(a.counters[0].enabled_seconds,1800);assert.equal(a.counters[0].service_seconds,720);assert.equal(a.counters[0].reserved_seconds,180);assert.equal(a.counters[0].utilization,0.4);assert.equal(a.counters[1].enabled_seconds,900);assert.equal(a.counters[1].utilization,0);
assert.equal(a.ml.length,2);assert.equal(a.ml[0].workspace_id,"fixture-workspace");assert.equal(a.events[0].dataset_kind,"LOCAL_DEMO");assert.equal(a.ml[0].configured_service_minutes,5);assert.equal(a.ml[1].configured_service_minutes,12);assert.equal(a.ml[0].compatible_open,1);assert.equal(a.ml[1].compatible_open,2);assert.equal(a.ml[0].label_available_at,at("10:03"));assert.equal(a.ml[1].arrivals_service_prev_15m,1);assert.equal(a.ml[1].completions_service_prev_15m,1);assert.deepEqual(a.demand.map(x=>x.arrivals),[3,1]);assert.ok(a.ml.every(x=>!Object.hasOwn(x,"counter_id")));assert.equal(a.quality.ml_rows,2);
const legacy=[e("JOIN","09:00",1,null,1,null,"guest",1),e("CALL","09:01",1,1,1,null,"staff",1),e("START","09:02",1,1,1,null,"staff",1),e("COMPLETE","09:04",1,1,1,null,"staff",1),e("CONFIG_SNAPSHOT","10:00",null,null,null,cfg(),"system")].map((x,i)=>({...x,revision:i+1}));
const l=analyze({dataset_kind:"LOCAL_DEMO",workspace_id:"fixture-workspace",until:legacy.length,as_of:at("10:15"),events:legacy},{days:1});
assert.equal(l.summary.mean_wait_seconds,120);assert.equal(l.summary.mean_service_seconds,120);assert.equal(l.ml.length,0);assert.equal(l.quality.ml_excluded_no_config,1);assert.equal(l.counters[0].enabled_seconds,900);
assert.throws(()=>analyze({...snapshot,events:events.slice(1)}),/gap/);
assert.throws(()=>analyze({...snapshot,events:[...events,{...events[0],type:"CALL"}]}),/Conflicting duplicate/);
const d=analyze({...snapshot,events:[events[0],...events]});assert.equal(d.quality.duplicates_removed,1);
const bad=events.map(x=>x.revision===4?{...x,type:"COMPLETE"}:x);assert.throws(()=>analyze({...snapshot,events:bad}),/Invalid terminal transition/);
assert.throws(()=>analyze({...snapshot,events:events.map(x=>x.revision===4?{...x,at:at("09:00")}:x)}),/non-monotonic/);
const closedEvents=events.slice(0,1).concat(e("INTAKE","10:05",null,null,null,cfg(5,false,false),"manager")).map((x,i)=>({...x,revision:i+1}));
assert.equal(analyze({...snapshot,events:closedEvents,until:2}).demand.length,0);
assert.ok(csv([{name:'=HYPERLINK("x")',n:3}],["name","n"]).includes("'=HYPERLINK"));
assert.equal(csv([],COLUMNS.ml).split("\r\n")[0],COLUMNS.ml.join(","));
let pages=0;const many=Array.from({length:501},(_,i)=>({...events[0],revision:i+1}));
const result=await fetchSnapshot(async(after,until)=>{pages++;const next=Math.min(after+500,501);assert.ok(until===null||until===501);return {dataset_kind:"LOCAL_DEMO",workspace_id:"fixture-workspace",until:501,next,done:next===501,as_of:at("10:30"),events:many.slice(after,next)}});
assert.equal(pages,2);assert.equal(result.events.length,501);
await assert.rejects(fetchSnapshot(async()=>({dataset_kind:"LOCAL_DEMO",workspace_id:"fixture-workspace",until:10,next:0,done:false,as_of:at("10:30"),events:[]})),/no progress/);
console.log("PASS: deterministic metric reconciliation, utilization clipping, legacy handling, no future leakage, demand zero/closed coverage, input rejection, CSV safety and paging.");


