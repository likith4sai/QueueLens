import React,{useState,useRef,useEffect} from "react";
import {Card,Badge,Btn,Empty} from "./views.jsx";
import {validatePlan,applyAdmissionHistory} from "../src/planner.mjs";
import {fetchSnapshot,analyze} from "../src/analytics.mjs";
const pct=v=>v===null?"—":(100*v).toFixed(1)+"%";
const num=v=>v===null?"—":v.toFixed(1);
const delta=(a,b,percent=false)=>a===null||b===null?"—":((b-a)>=0?"+":"")+(percent?100*(b-a):b-a).toFixed(1)+(percent?" pp":"");
function fromWorkspace(d){
 const services=d.services.filter(s=>s.enabled).map(s=>({id:s.id,name:s.name,minutes:s.minutes,target:s.target,rate:Math.round(Math.min(120,Math.max(1,15/s.minutes))*10)/10,patience:Math.max(20,s.target*2),rateSource:"Illustrative"}));
 const ids=new Set(services.map(s=>s.id)),baseline=d.counters.filter(c=>c.enabled&&!c.draining).map(c=>({name:c.name+" (#"+c.id+")",skills:c.service_ids.filter(id=>ids.has(id))})).filter(c=>c.skills.length);
 return {workspaceRevision:d.revision,workspaceName:d.name,services,baseline,alternative:baseline.map(c=>({...c,skills:[...c.skills]})),hours:4,replicates:8,seed:551001,cv:.5,noShow:3,demandSource:"Illustrative assumptions (edit before relying on results)",history:null};
}
function exportResult(value){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="queuelens-business-plan.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
function Metric({label,a,b,percent=false,format=percent?pct:num}){return <div className="lab-comparison"><span>{label}</span><div><small>Current plan</small><b>{format(a)}</b></div><div><small>Alternative</small><b>{format(b)}</b></div><strong>{delta(a,b,percent)}</strong></div>}
export function BusinessPlanner({d,id,auth,api}){
 const [plan,setPlan]=useState(()=>fromWorkspace(d)),[result,setResult]=useState(null),[running,setRunning]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(""),[note,setNote]=useState("");
 const worker=useRef(null),mounted=useRef(true);useEffect(()=>()=>{mounted.current=false;worker.current?.terminate()},[]);
 const edit=(key,value)=>{setPlan(p=>({...p,[key]:value}));setError("")};
 function editService(id,key,value){setPlan(p=>({...p,services:p.services.map(s=>s.id===id?{...s,[key]:value,...(key==="rate"?{rateSource:"Manually set"}:{})}:s),...(key==="rate"?{demandSource:"Edited rates; inspect each service source"}:{})}));setError("")}
 function addCounter(){setPlan(p=>{let n=p.alternative.length+1;while(p.alternative.some(c=>c.name==="Proposed counter "+n))n++;return {...p,alternative:[...p.alternative,{name:"Proposed counter "+n,skills:p.services.map(s=>s.id)}]}})}
 async function history(){
  if(loading||running)return;setError("");setLoading(true);setNote("");
  try{const snap=await fetchSnapshot((after,until)=>api("w/"+id+"/events?after="+after+(until===null?"":"&until="+until),{auth})),report=analyze(snap,{days:7});
   if(!mounted.current)return;
   setPlan(p=>applyAdmissionHistory(p,report,snap));
   setNote("Loaded average admitted arrivals per hour from complete recorded 15-minute intervals. This is not unmet demand or a peak forecast. Services with fewer than four intervals keep their existing values. Review zero estimates and capacity assumptions.");
  }catch(e){if(mounted.current)setError("Could not load historical assumptions: "+e.message)}finally{if(mounted.current)setLoading(false)}
 }
 function run(){
  if(running||loading)return;setError("");setNote("");let frozen;
  try{frozen=JSON.parse(JSON.stringify(plan));validatePlan(frozen);worker.current?.terminate();const w=new Worker("/planner-worker.js",{type:"module"});worker.current=w;setRunning(true);
   w.onmessage=e=>{if(worker.current!==w)return;setRunning(false);w.terminate();worker.current=null;if(e.data.ok)setResult(e.data.result);else setError(e.data.error)};
   w.onerror=()=>{if(worker.current!==w)return;w.terminate();worker.current=null;setRunning(false);setError("The local simulation worker failed. Check browser support and reload.")};
   w.postMessage(frozen);
  }catch(e){setRunning(false);setError(e.message)}
 }
 const stop=()=>{worker.current?.terminate();worker.current=null;setRunning(false);setNote("Simulation stopped. No live queue settings changed.")};
 const stale=result&&JSON.stringify(result.assumptions)!==JSON.stringify(plan),r=result,a=r?.baseline,b=r?.alternative;
 return <Card className="business-planner"><div className="section-head"><div><h2>Plan your business</h2><p className="muted">Compare a future empty-start shift with currently open, non-draining counters assigned to enabled services. Edit assumed demand, service time, patience and the proposed counter skills. No automatic live changes.</p></div><Badge tone="amber">Simulation</Badge></div>
 <div className="row"><Btn kind="secondary" disabled={running||loading} onClick={()=>{setPlan(fromWorkspace(d));setResult(null);setError("");setNote("Refreshed from current workspace.")}}>Refresh from workspace</Btn><Btn kind="secondary" disabled={running||loading} onClick={history}>{loading?"Reading history…":"Use recent admission history"}</Btn><small>Workspace revision {plan.workspaceRevision}</small></div>
 {!plan.services.length?<Empty>Enable at least one service, then refresh this planner.</Empty>:<>
 <h3>Expected demand and service assumptions</h3><p className="muted">{plan.demandSource}. Initial demand values are illustrative, not fitted. Admission history measures accepted visits, not rejected customers.</p>
 <div className="planner-services">{plan.services.map(s=><div className="planner-service" key={s.id}><div><b>{s.name}</b><small className="muted">{s.rateSource}</small></div>{[["rate","Arrivals / hour",0,120,.1],["minutes","Mean service minutes",1,120,.1],["target","Wait target minutes",1,240,1],["patience","Mean patience minutes",1,240,1]].map(([key,label,min,max,step])=><label key={key}>{label}<input aria-label={s.name+" "+label} type="number" min={min} max={max} step={step} value={s[key]} disabled={running||loading} onChange={e=>editService(s.id,key,Number(e.target.value))}/></label>)}</div>)}</div>
 <div className="lab-controls planner-inputs">{[["hours","Shift hours",1,6,1],["replicates","Matched runs",3,12,1],["cv","Service variability (CV)",0,1.5,.1],["noShow","No-show %",0,30,1],["seed","Random seed",1,2147483647,1]].map(([key,label,min,max,step])=><label key={key}>{label}<input type="number" min={min} max={max} step={step} value={plan[key]} disabled={running||loading} onChange={e=>edit(key,Number(e.target.value))}/></label>)}</div>
 <div className="lab-layouts"><div className="prediction-summary"><h3>Current open layout</h3>{plan.baseline.length?plan.baseline.map(c=><div className="lab-counter" key={c.name}><b>{c.name}</b><small>{c.skills.map(id=>plan.services.find(s=>s.id===id).name).join(", ")}</small></div>):<p>No eligible open counters. Arrivals are blocked by this baseline.</p>}</div>
 <div className="prediction-summary"><div className="section-head"><h3>Proposed layout</h3><Btn kind="secondary" disabled={running||loading||plan.alternative.length>=12} onClick={addCounter}>Add flexible counter</Btn></div>
 {plan.alternative.map((c,i)=><fieldset className="planner-counter" key={c.name}><legend>{c.name}</legend>{plan.services.map(s=><label className="check" key={s.id}><input type="checkbox" disabled={running||loading} checked={c.skills.includes(s.id)} onChange={e=>setPlan(p=>({...p,alternative:p.alternative.map((row,j)=>j!==i?row:{...row,skills:e.target.checked?[...row.skills,s.id]:row.skills.filter(x=>x!==s.id)})}))}/>{s.name}</label>)}<Btn kind="secondary" disabled={running||loading} onClick={()=>edit("alternative",plan.alternative.filter((_,j)=>j!==i))}>Remove counter</Btn></fieldset>)}</div></div>
 <div className="row"><Btn disabled={running||loading} onClick={run}>{running?"Simulating…":"Compare layouts"}</Btn>{running&&<Btn kind="secondary" onClick={stop}>Cancel simulation</Btn>}<small>Up to 12 runs, 6 hours, 240 arrivals/hour total. Runs locally in a separate browser thread.</small></div></>}
 {error&&<div className="error" role="alert">{error}</div>}{note&&<div className="notice" role="status">{note}</div>}
 {r&&<div className="planner-results" aria-live="polite"><div className="section-head"><h3>Simulated comparison</h3><Badge tone="amber">SIMULATED · {r.paired.length} matched runs</Badge></div>{stale&&<div className="notice">Settings changed. These results are for the last completed comparison. Run again to update them.</div>}
 <p>{r.interpretation}</p><p className="muted">Matched {a.attempts} attempted arrivals. The denominator is all attempts, including blocked admissions, cancellations, no-shows and pending visits. Wait statistics are conditional on service starting. Both layouts use the same customer attributes.</p>
 <div className="lab-comparisons">
 {[
 ["Started within wait target",a.targetRate,b.targetRate,true],["Completed by shift end",a.completionRate,b.completionRate,true],["Mean wait (minutes)",a.meanWait,b.meanWait],["P90 wait (minutes)",a.p90Wait,b.p90Wait],["Blocked arrivals",a.blocked,b.blocked],["Blocked: no compatible counter",a.blockedNoCounter,b.blockedNoCounter],["Blocked: queue at 200 active visits",a.blockedCapacity,b.blockedCapacity],["Cancelled while waiting",a.cancelRate,b.cancelRate,true],["No-show",a.noShowRate,b.noShowRate,true],["Pending / in service",a.pendingRate,b.pendingRate,true],["Scheduled counter-hours per run",a.staffHoursPerRun,b.staffHoursPerRun],["Serving utilization",a.utilization,b.utilization,true]
 ].map(([label,x,y,percent])=><Metric key={label} label={label} a={x} b={y} percent={!!percent}/>)}</div>
 <h3>Service-level target attainment</h3>{a.service.map((s,i)=><Metric key={s.id} label={s.name+" ("+s.attempts+" attempts)"} a={s.targetRate} b={b.service[i].targetRate} percent/>)}
 <p className="muted">Paired run target-gain range: {r.deltaRange?r.deltaRange.map(x=>(x*100).toFixed(1)+" pp").join(" to "):"not estimable"}. This range is descriptive variation, not a confidence interval. Assumes constant demand, same skill-specific service durations, trained staff and automatic FIFO dispatch and the live 200-active-visit cap; no breaks, existing backlog, wages, transfer or recall modeled. Use as a planning hypothesis, not a validated efficiency claim.</p>
 <Btn kind="secondary" onClick={()=>exportResult(r)}>Export business comparison</Btn></div>}
 </Card>
}
