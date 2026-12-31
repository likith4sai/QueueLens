import React,{useEffect,useMemo,useState} from "react";
import {Card,Btn,Badge,Empty} from "./views.jsx";
import {fetchSnapshot,analyze,csv,COLUMNS} from "../src/analytics.mjs";
import {PredictionLab} from "./prediction.jsx";
const mins=n=>n===null?"—":(n/60).toFixed(1)+" min";
const pct=n=>n===null?"—":(100*n).toFixed(1)+"%";
const date=x=>x?new Date(x).toISOString().replace("T"," ").slice(0,16)+" UTC":"Unavailable";
function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
function Metric({label,value,desc}){return <Card><p className="muted">{label}</p><div className="metric">{value}</div><small>{desc}</small></Card>}
function Trend({rows,days}){
 if(!rows.some(x=>x.arrivals||x.completed))return <Empty>No arrivals or completions in this window.</Empty>;
 const max=Math.max(1,...rows.map(x=>Math.max(x.arrivals,x.completed)));
 return <div className="trend-scroll"><div className="trend-chart" role="img" aria-label="Admissions and completed services by UTC time bucket">{rows.map(r=><div className="trend-column" key={r.start} title={r.start+" | "+r.arrivals+" arrivals | "+r.completed+" completions"}><div className="bars"><div className="bar arrivals" style={{height:(r.arrivals/max*100)+"%"}}/><div className="bar completions" style={{height:(r.completed/max*100)+"%"}}/></div><small>{days===1?r.start.slice(11,16):r.start.slice(5,10)}</small></div>)}</div><div className="chart-legend"><span><i className="legend-arrival"/>Arrivals</span><span><i className="legend-complete"/>Completed</span><span>Peak bucket: {max} tickets</span></div><details><summary>View chart data</summary><div className="table-wrap"><table><thead><tr><th>UTC bucket</th><th>Arrivals</th><th>Completed</th></tr></thead><tbody>{rows.map(r=><tr key={r.start}><td>{date(r.start)}</td><td>{r.arrivals}</td><td>{r.completed}</td></tr>)}</tbody></table></div></details></div>;
}
export function Analytics({id,auth,api}){
 const [snapshot,setSnapshot]=useState(null),[days,setDays]=useState(7),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function refresh(){
  setBusy(true);setError("");try{
   const s=await fetchSnapshot((after,until)=>api("w/"+id+"/events?after="+after+(until===null?"":"&until="+until),{auth}));
   analyze(s,{days});setSnapshot(s);
  }catch(e){setError(e.message);setSnapshot(null)}finally{setBusy(false)}
 }
 useEffect(()=>{refresh()},[id,auth]);
 const report=useMemo(()=>snapshot?analyze(snapshot,{days}):null,[snapshot,days]);
 const stamp=snapshot?.as_of?.slice(0,10)||"";
 const exportCsv=(kind)=>{if(!report)return;download("queuelens-"+kind+"-"+stamp+".csv",csv(report[kind],COLUMNS[kind]),"text/csv;charset=utf-8")};
 return <>
 <Card><div className="section-head analytics-toolbar"><div><h2>Historical performance</h2><p className="muted">Recorded workspace activity, not simulated business performance.</p></div><div className="row"><label className="inline-label">Window<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><Btn kind="secondary" onClick={refresh} disabled={busy}>{busy?"Refreshing…":"Refresh data"}</Btn></div></div>
 {snapshot&&<div className="row"><Badge tone="green">Revision {snapshot.until}</Badge><small>Snapshot: {date(snapshot.as_of)} · UTC reporting</small></div>}</Card>
 {error&&<div className="error" role="alert">Data validation or export failed: {error}</div>}
 {!report?<Card><Empty>{busy?"Reconstructing recorded events…":"No validated snapshot available."}</Empty></Card>:<>
 <div className="metrics">{[
 ["Arrivals",report.summary.arrivals,"Joined during selected window"],
 ["Average wait",mins(report.summary.mean_wait_seconds),report.summary.wait_samples+" started tickets"],
 ["Completed",report.summary.completed,report.summary.service_samples+" observed service durations"],
 ["Pre-service exit",pct(report.summary.abandonment_proxy),report.summary.abandoned+" of "+report.summary.resolved+" resolved join-cohort tickets"]
 ].map(([label,value,desc])=><Metric key={label} label={label} value={value} desc={desc}/>)}</div>
 <div className="panels"><Card><div className="section-head"><div><h2>Queue activity</h2><p className="muted">{days===1?"Hourly":"Daily"} arrivals and completions (UTC)</p></div></div><Trend rows={report.trend} days={days}/></Card><Card><h2>Service outcomes</h2><p className="muted">Wait and service duration (observed samples)</p><div className="analytics-list">{[
 ["Median wait",mins(report.summary.p50_wait_seconds)],["P90 wait",mins(report.summary.p90_wait_seconds)],["Average service",mins(report.summary.mean_service_seconds)],["Wait target met",report.summary.sla_samples?pct(report.summary.sla_met/report.summary.sla_samples):"—"],["Cancelled",report.summary.cancelled],["No-show",report.summary.no_show],["Join cohort pending",report.summary.pending]
 ].map(([name,v])=><div key={name}><span>{name}</span><b>{v}</b></div>)}</div><p className="muted">Pre-service exit includes cancellations and no-shows; it is an abandonment proxy, not a verified reason for leaving.</p></Card></div>
 <Card><h2>Service breakdown</h2><p className="muted">Arrivals use original service; starts and completions use the service actually delivered, at their own event timestamps.</p>{!report.byService.length?<Empty>No service history.</Empty>:<div className="table-wrap"><table><thead><tr><th>Service</th><th>Arrivals</th><th>Started</th><th>Completed</th><th>Avg wait</th><th>Avg service</th></tr></thead><tbody>{report.byService.map(s=><tr key={s.service_id}><td><b>{s.name}</b></td><td>{s.arrivals}</td><td>{s.started}</td><td>{s.completed}</td><td>{mins(s.mean_wait_seconds)}</td><td>{mins(s.mean_service_seconds)}</td></tr>)}</tbody></table></div>}</Card>
 <Card><div className="section-head"><div><h2>Counter utilization</h2><p className="muted">Serving time ÷ known enabled time. Called/reserved time is not classified as serving.</p></div><Badge>{report.quality.configuration_observed_since?"Observed coverage":"No known exposure"}</Badge></div>{report.counters.length?report.counters.map(c=><div className="counter-util" key={c.counter_id}><div><b>{c.name}</b><small>{mins(c.enabled_seconds)} enabled · {mins(c.service_seconds)} serving · {mins(c.reserved_seconds)} reserved</small></div><div className="util-track"><span style={{width:(c.utilization===null?0:Math.min(100,c.utilization*100))+"%"}}/></div><b>{pct(c.utilization)}</b></div>):<Empty>Counter exposure is not yet available.</Empty>}<p className="muted">Configuration coverage begins {date(report.quality.configuration_observed_since)}. Enabled time is application-recorded availability, not verified staff attendance.</p></Card>
 <PredictionLab report={report}/>
 <Card><div className="section-head"><div><h2>Data pipeline and export</h2><p className="muted">Validated, revision-consistent data for reproducible analysis and later model training.</p></div><Badge tone="green">Validated</Badge></div><div className="pipeline-grid">{[["Event records",report.quality.record_count],["ETA training rows",report.quality.ml_rows],["Complete demand buckets",report.demand.length],["Unlabeled join cohort",report.quality.unlabeled_joins]].map(([label,n])=><div key={label}><span>{label}</span><b>{n}</b></div>)}</div><p className="muted">Legacy events: {report.quality.legacy_events} · Served rows excluded for missing historical configuration: {report.quality.ml_excluded_no_config} · Exception journeys excluded from ETA labels: {report.quality.ml_excluded_exceptions} · Deduplicated records: {report.quality.duplicates_removed}</p><p className="muted">ETA rows contain features observable at join time and a separate service-start label. Demand rows cover complete 15-minute observed intervals only. Exports preserve their source label (local or pilot operational data). They are not a validated real-world training dataset.</p><div className="row export-buttons"><Btn kind="secondary" onClick={()=>exportCsv("events")}>Events CSV (all)</Btn><Btn kind="secondary" onClick={()=>exportCsv("tickets")}>Tickets CSV</Btn><Btn kind="secondary" onClick={()=>exportCsv("ml")}>ETA features CSV</Btn><Btn kind="secondary" onClick={()=>exportCsv("demand")}>Demand CSV</Btn><Btn kind="secondary" onClick={()=>download("queuelens-snapshot-"+stamp+".json",JSON.stringify(snapshot,null,2),"application/json")}>Replay JSON (all)</Btn></div></Card>
 </>}
 </>;
}

