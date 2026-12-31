import React,{useMemo,useState} from "react";
import {Card,Badge,Btn,Empty} from "./views.jsx";
import lab from "../data/optimization-v1/summary.json";
import {bottlenecks} from "../src/operations.mjs";
import {BusinessPlanner} from "./business-planner.jsx";
const pct=x=>(100*x).toFixed(1)+"%";
const pp=x=>(x>=0?"+":"")+(100*x).toFixed(1)+" pp";
const num=x=>x==null?"—":x.toFixed(1);
function download(obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="queuelens-what-if.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
function Comparison({label,base,value,format,positive}){
 const delta=value-base;return <div className="lab-comparison"><span>{label}</span><div><small>Current layout</small><b>{format(base)}</b></div><div><small>Alternative</small><b>{format(value)}</b></div><strong className={delta===0?"muted":positive===null?"":(positive?delta>0:delta<0)?"lab-green":"lab-amber"}>{format===pct?pp(delta):(delta>=0?"+":"")+num(delta)}</strong></div>
}
export function OperationsLab({d,id,auth,api}){
 const [domain,setDomain]=useState("food"),[regime,setRegime]=useState("peak"),[budget,setBudget]=useState("same_staff"),[alternative,setAlternative]=useState("recommended");
 const scenario=lab.results[domain][regime],rec=scenario.recommendations[budget];
 const allowed=Object.keys(lab.plans).filter(k=>budget==="extra_allowed"||k!=="extra_flex");
 const selected=alternative==="recommended"?rec.recommended:allowed.includes(alternative)?alternative:rec.recommended;
 const base=scenario.audit.baseline,current=scenario.audit[selected],profile=lab.domains[domain];
 const signals=useMemo(()=>bottlenecks(d),[d]);
 return <>
 <Card><div className="section-head"><div><h2>Current bottlenecks</h2><p className="muted">Signals from the current workspace snapshot. Shared counters can serve several queues; capacity counts are not additive.</p></div><Badge>Observed queue state</Badge></div>
 {signals.length?<div className="lab-signals">{signals.map(s=><div className="lab-signal" key={s.service_id}><div className="section-head"><b>{s.name}</b><Badge tone={s.rank>=2?"amber":s.rank===0?"green":""}>{s.status}</Badge></div><div className="lab-statline"><span><b>{s.waiting}</b> waiting</span><span><b>{s.compatible}</b> eligible open</span><span><b>{s.idle}</b> idle</span><span><b>{s.overdue}</b> overdue</span></div><p className="muted">Oldest wait: {s.oldest==null?"—":num(s.oldest)+" min"} · target {s.target} min. {s.action}</p></div>)}</div>:<Empty>Awaiting a manager workspace snapshot.</Empty>}
 </Card>
 <BusinessPlanner key={id} d={d} id={id} auth={auth} api={api}/>
 <details className="research-details"><summary>Advanced research benchmarks</summary><Card><div className="section-head"><div><h2>Staffing what-if</h2><p className="muted">Select a simulated scenario and compare alternative counter layouts using matched arrivals. No live workspace settings are changed.</p></div><Badge tone="amber">SIMULATED</Badge></div>
 <div className="lab-controls"><label>Business scenario<select value={domain} onChange={e=>{setDomain(e.target.value);setAlternative("recommended")}}>{Object.entries(lab.domains).map(([k,v])=><option key={k} value={k}>{v.name}</option>)}</select></label><label>Demand pattern<select value={regime} onChange={e=>{setRegime(e.target.value);setAlternative("recommended")}}><option value="normal">Normal</option><option value="peak">Peak hours</option><option value="surge">Surge + closure</option></select></label><label>Staffing budget<select value={budget} onChange={e=>{setBudget(e.target.value);setAlternative("recommended")}}><option value="same_staff">Keep 3 counters</option><option value="extra_allowed">Allow up to 4 counters</option></select></label><label>Counter layout<select value={alternative} onChange={e=>setAlternative(e.target.value)}><option value="recommended">Evidence-gated recommendation</option>{allowed.map(k=><option value={k} key={k}>{lab.plans[k].label}</option>)}</select></label></div>
 <div className="lab-recommend"><div><small>Research recommendation</small><h3>{lab.plans[rec.recommended].label}</h3><p>{rec.gate_passed?"Planning-selected layout passed the independent audit gate.":"No planning-selected alternative passed every audit gate; keep the baseline."}</p><small>Planning pick: {lab.plans[rec.planning_pick].label} · audit target gain {pp(rec.target_delta)} · 95% paired interval [{pp(rec.ci[0])}, {pp(rec.ci[1])}]</small></div><Badge tone={rec.gate_passed?"green":"amber"}>{rec.gate_passed?"Research gate passed":"Baseline preferred"}</Badge></div>
 <div className="lab-layouts">{[["Current layout","baseline"],["Selected alternative",selected]].map(([label,key])=><div key={label} className="prediction-summary"><h3>{label}</h3><p className="muted">{lab.plans[key].label}</p>{lab.plans[key].skills.map((skills,i)=><div className="lab-counter" key={i}><b>Counter {i+1}</b><small>{skills.map(n=>profile.services[n-1]).join(" · ")}</small></div>)}</div>)}</div>
 <h3>Matched audit comparison</h3><p className="muted">{base.runs} independent six-hour runs per layout, {base.joins} matched joined customers. Target attainment uses all joined customers, including unresolved and pre-service exits. Waits are conditional on starts.</p>
 <div className="lab-comparisons">
 <Comparison label="Started within target" base={base.target_rate} value={current.target_rate} format={pct} positive={true}/>
 <Comparison label="Completed by cutoff" base={base.completion_rate} value={current.completion_rate} format={pct} positive={true}/>
 <Comparison label="Mean wait (minutes)" base={base.mean_wait} value={current.mean_wait} format={num} positive={false}/>
 <Comparison label="P90 wait (minutes)" base={base.p90_wait} value={current.p90_wait} format={num} positive={false}/>
 <Comparison label="Cancelled while waiting" base={base.cancel_rate} value={current.cancel_rate} format={pct} positive={false}/>
 <Comparison label="No-show" base={base.no_show_rate} value={current.no_show_rate} format={pct} positive={null}/>
 <Comparison label="Pending / in service" base={base.pending_rate} value={current.pending_rate} format={pct} positive={false}/>
 <Comparison label="Scheduled counter-hours / run" base={base.staff_hours_per_run} value={current.staff_hours_per_run} format={num} positive={null}/>
 <Comparison label="Completions / scheduled counter-hour" base={base.completed_per_staff_hour} value={current.completed_per_staff_hour} format={num} positive={true}/>
 </div>
 <h3>Service-level target attainment</h3>{base.services.map((s,i)=><div className="lab-service" key={s.name}><b>{s.name} <small>({profile.targets[i]} min target)</small></b><div className="lab-track"><span style={{width:pct(s.target_rate)}}/></div><small>Current: {pct(s.target_rate)}</small><div className="lab-track alt"><span style={{width:pct(current.services[i].target_rate)}}/></div><small>Alternative: {pct(current.services[i].target_rate)} · {pp(current.services[i].target_rate-s.target_rate)}</small></div>)}
 <p className="muted">Assumes trained staff, unchanged service-time distributions and automatic compatible FIFO. Closure schedule is included, but training, salary and switching costs are not modeled. Scenario profiles are illustrative, not fitted to this workspace. Review any proposal with staff before changes.</p>
 <Btn kind="secondary" onClick={()=>download({dataset_kind:"SIMULATED",domain,regime,budget,selected,rec,baseline:base,alternative:current,skills:lab.plans[selected].skills})}>Export scenario comparison</Btn>
 </Card></details></>
}
