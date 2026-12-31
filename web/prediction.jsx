import React from "react";
import {Card,Badge,Empty} from "./views.jsx";
import artifact from "../data/ml-v1/models.json";
import results from "../data/ml-v1/summary.json";
import {score,demandInputs} from "../src/prediction.mjs";
const models=artifact.models;
const labels={ridge:"Ridge regression",log_ridge:"Log-target ridge",boost_d2:"Boosted trees (depth 2)",boost_d3:"Boosted trees (depth 3)",queue_depth:"Queue depth",workload:"Workload",historical_median:"Historical median",historical_slot_median:"Historical median",rolling4:"Rolling four intervals",last_bucket:"Previous interval"};
const min=s=>s==null?"Unavailable":(s/60).toFixed(1)+" min";
const count=x=>x==null?"Unavailable":x.toFixed(1);
export function PredictionLab({report}){
 const e=results.tasks.eta,d=results.tasks.demand;
 const active=report.tickets.filter(t=>["WAITING","CALLED"].includes(t.status)&&t.features).slice(-5).reverse();
 const demand=demandInputs(report);
 return <Card><div className="section-head"><div><h2>Prediction lab</h2><p className="muted">Experimental models trained on synthetic queues. No real-world validation.</p></div><Badge>Research only</Badge></div>
 <div className="panels">{[["Waiting time",e,"seconds"],["Demand",d,"joins / 15 min"]].map(([name,r,unit])=><div className="prediction-summary" key={name}><div className="section-head"><b>{name}</b><Badge tone={r.research_gate_passed?"green":"amber"}>{r.research_gate_passed?"Research gate passed":"Baseline preferred"}</Badge></div><p className="muted">{labels[r.selected]} · {r.n.toLocaleString()} eligible fresh-audit samples</p><div className="analytics-list"><div><span>Model MAE</span><b>{r.model_mae.toFixed(2)} {unit}</b></div><div><span>{labels[r.strongest_baseline]} MAE</span><b>{r.baseline_mae.toFixed(2)} {unit}</b></div></div></div>)}</div>
 <h3>Initial wait estimates</h3><p className="muted">Reconstructed from the exact information available when each pending ticket joined. These are not continuously updated ETAs; customers still receive the configured queue estimate. A model abstains outside its training ranges.</p>
 {active.length?<div className="table-wrap prediction-table"><table role="table"><thead><tr><th>Ticket</th><th>Service</th><th>Joined (UTC)</th><th>Initial baseline</th><th>Experimental ML</th></tr></thead><tbody>{active.map(t=>{const p=score(models.eta,t.features);return <tr key={t.ticket_number}><td data-label="Ticket">#{t.ticket_number}</td><td data-label="Service">{t.service_name}</td><td data-label="Joined (UTC)">{t.joined_at.slice(11,19)}</td><td data-label="Initial baseline">{min(t.features.baseline_wait_minutes==null?null:t.features.baseline_wait_minutes*60)}</td><td data-label="Experimental ML">{p.value==null?<span title={p.reason}>Unavailable · {p.reason}</span>:min(p.value)}</td></tr>})}</tbody></table></div>:<Empty>No pending tickets with observed join features.</Empty>}
 <h3>15-minute service demand</h3><p className="muted">Forecast for the current UTC interval at its start, using only four prior complete eligible intervals. Rolling average remains the preferred demand method; no partial current-bucket count is used.</p>
 {demand.length?<div className="table-wrap prediction-table"><table role="table"><thead><tr><th>Service</th><th>Interval (UTC)</th><th>Rolling average</th><th>Experimental ML</th></tr></thead><tbody>{demand.map(r=>{const p=score(models.demand,r);return <tr key={r.service_id}><td data-label="Service">{r.name}</td><td data-label="Interval (UTC)">{r.bucket_start_utc.slice(11,16)}–{r.bucket_end_utc.slice(11,16)}</td><td data-label="Rolling average">{r.rolling4_arrivals==null?"Need 4 complete buckets":count(r.rolling4_arrivals)}</td><td data-label="Experimental ML">{p.value==null?<span title={p.reason}>Unavailable · {p.reason}</span>:count(p.value)}</td></tr>})}</tbody></table></div>:<Empty>No continuously open service for this forecast interval.</Empty>}
 <small>Audit: {results.audit_runs} independent runs, {results.audit_joins.toLocaleString()} simulated joins. Model predictions are conditional on service start and must not be interpreted as guaranteed waits.</small>
 </Card>
}
