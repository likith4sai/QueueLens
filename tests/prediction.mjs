import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {score,demandInputs} from "../src/prediction.mjs";
import {analyze} from "../src/analytics.mjs";
const data=JSON.parse(readFileSync("data/ml-v1/models.json")),fixture=JSON.parse(readFileSync("data/ml-v1/parity.json"));
const timing={};let total=0,maxError=0;
for(const [task,examples] of Object.entries(fixture)){
 const art=data.models[task];
 for(const ex of examples){
  const raw=score(art,ex.features,{requireRange:false});assert.ok(raw.value!==null);
  const delta=Math.abs(raw.value-ex.expected);maxError=Math.max(maxError,delta);assert.ok(delta<=1e-6*Math.max(1,Math.abs(ex.expected)));
  assert.equal(raw.supported,ex.supported);
  const guarded=score(art,ex.features);assert.equal(guarded.value!==null,ex.supported);
  total++;
 }
 const incomplete={...examples[0].features};delete incomplete[art.features[0]];assert.equal(score(art,incomplete).value,null);
 const outside={...examples[0].features,[art.features[0]]:art.train_max[0]+100};assert.equal(score(art,outside).reason,"outside training feature ranges");
 const n=20000;let sum=0;for(let i=0;i<2000;i++)sum+=score(art,examples[i%examples.length].features,{requireRange:false}).value;
 const start=performance.now();for(let i=0;i<n;i++)sum+=score(art,examples[i%examples.length].features,{requireRange:false}).value;
 const elapsed=performance.now()-start;assert.ok(Number.isFinite(sum));timing[task]={calls:n,total_ms:elapsed,mean_ms:elapsed/n};
}
const cfg=accepting=>JSON.stringify({accepting,services:[{id:1,name:"Service",minutes:5,target:15,enabled:1}],counters:[{id:1,name:"Counter",service_ids:[1],enabled:1}]});
const event=(revision,type,at,detail,ticket=null,service=null,actor="manager")=>({revision,type,at,detail,ticket,service,actor,counter:null,schema_version:2});
const start=event(1,"CONFIG_SNAPSHOT","2026-01-05T10:00:00.000Z",cfg(true),null,null,"system");
const join=event(2,"JOIN","2026-01-05T11:02:00.000Z",'{"source":"VIRTUAL"}',1,1,"guest");
const snapshot={dataset_kind:"LOCAL_DEMO",workspace_id:"fixture",until:2,as_of:"2026-01-05T11:05:00.000Z",events:[start,join]};
const report=analyze(snapshot,{days:1});
assert.equal(report.tickets[0].features.waiting_total,0);assert.equal(report.ml.length,0);
assert.deepEqual(demandInputs(report).map(r=>[r.lag1_arrivals,r.rolling4_arrivals]),[[0,0]]);
// A partial current interval's join never changes the lags; later intake closure suppresses.
assert.deepEqual(demandInputs(analyze({...snapshot,events:[start],until:1},{days:1})).map(r=>r.rolling4_arrivals),[0]);
const paused=event(3,"INTAKE","2026-01-05T11:03:00.000Z",cfg(false));
assert.equal(demandInputs(analyze({...snapshot,events:[start,join,paused],until:3},{days:1})).length,0);
const gap=event(2,"INTAKE","2026-01-05T10:17:00.000Z",cfg(false));
const resume=event(3,"INTAKE","2026-01-05T10:32:00.000Z",cfg(true));
const shifted={...join,revision:4};assert.equal(demandInputs(analyze({...snapshot,events:[start,gap,resume,shifted],until:4},{days:1}))[0].rolling4_arrivals,null);
writeFileSync("data/ml-v1/inference_latency.json",JSON.stringify({scope:"Local Node.js single-process pure prediction, warmed batch mean; excludes replay/network/DOM",node:process.version,platform:process.platform,arch:process.arch,parity_rows:total,max_absolute_difference:maxError,timing},null,2)+"\n");
console.log("PASS: parity rows",total,"max abs difference",maxError,"input guards, point-in-time and closure checks; local batch mean ms",timing);
