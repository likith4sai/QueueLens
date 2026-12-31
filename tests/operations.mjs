import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bottlenecks} from "../src/operations.mjs";
const now=Date.parse("2026-01-05T10:20:00Z");
const services=[1,2,3,4,5].map(id=>({id,name:"Service "+id,target:10,enabled:true}));
const ticket=(service_id,minutes,status="WAITING",counter_id=null)=>({service_id,joined_at:new Date(now-minutes*60000).toISOString(),status,counter_id});
const state={counts:{WAITING:4},services,counters:[{id:1,enabled:true,service_ids:[2]},{id:2,enabled:true,service_ids:[3]},{id:3,enabled:true,service_ids:[4]}],active:[ticket(1,5),ticket(2,12),ticket(3,2),ticket(3,3,"CALLED",2),ticket(4,1)]};
assert.deepEqual(bottlenecks(state,now).map(x=>x.status),["No compatible counter","Wait target exceeded","Capacity pressure","Idle eligible capacity","Clear"]);
assert.equal(bottlenecks(state,now)[1].overdue,1);assert.deepEqual(bottlenecks({}),[]);
const s=JSON.parse(readFileSync("data/optimization-v1/summary.json")),r=JSON.parse(readFileSync("data/optimization-v1/runs.json")).runs;
assert.equal(r.length,1050);assert.equal(s.run_count,r.length);
const pairs=new Map();for(const x of r){const k=[x.domain,x.regime,x.split,x.seed].join("/");if(!pairs.has(k))pairs.set(k,[]);pairs.get(k).push(x);assert.equal(x.joins,x.completed+x.cancelled+x.no_show+x.not_started_pending+x.in_service);assert.equal(x.attempts,x.blocked+x.joins);assert.ok(x.within_target<=x.starts)}
assert.equal(pairs.size,210);for(const a of pairs.values()){assert.equal(a.length,5);assert.equal(new Set(a.map(x=>x.signature)).size,1);assert.equal(new Set(a.map(x=>x.joins)).size,1)}
let passed=0;for(const [domain,regimes] of Object.entries(s.results))for(const [regime,sc] of Object.entries(regimes)){
 const available=r.filter(x=>x.domain===domain&&x.regime===regime);
 assert.equal(new Set(available.filter(x=>x.split==="planning").map(x=>x.seed)).size,6);
 assert.equal(new Set(available.filter(x=>x.split==="audit").map(x=>x.seed)).size,8);
 for(const [plan,a] of Object.entries(sc.audit)){
  const rows=available.filter(x=>x.split==="audit"&&x.plan===plan);assert.equal(rows.length,8);
  const sum=k=>rows.reduce((v,x)=>v+x[k],0);assert.equal(sum("joins"),a.joins);assert.equal(sum("within_target")/sum("joins"),a.target_rate);
  assert.ok(Math.abs(a.completion_rate+a.cancel_rate+a.no_show_rate+a.pending_rate-1)<1e-10);
 }
 for(const [budget,rec] of Object.entries(sc.recommendations)){
  const choices=Object.keys(s.plans).filter(k=>budget==="extra_allowed"||k!=="extra_flex");
  choices.sort((a,b)=>sc.planning[b].target_rate-sc.planning[a].target_rate||sc.planning[b].completion_rate-sc.planning[a].completion_rate||sc.planning[a].staff_hours_per_run-sc.planning[b].staff_hours_per_run);
  assert.equal(rec.planning_pick,choices[0]);assert.equal(rec.gate_passed,rec.planning_pick!=="baseline"&&Object.values(rec.checks).every(Boolean));assert.equal(rec.recommended,rec.gate_passed?rec.planning_pick:"baseline");if(rec.gate_passed)passed++;
 }
}
console.log("PASS: live bottleneck cases, 210 matched cohorts, 1050 reconciled policy outcomes, planning-only selection and gates ("+passed+" passed).");
