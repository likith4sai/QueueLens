import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {analyze,csv,COLUMNS} from "../src/analytics.mjs";
const out=resolve(process.argv[2]??"data/synthetic-v1"),manifest=JSON.parse(readFileSync(join(out,"manifest.json"),"utf8"));
const extra=["split","domain","regime","replicate","seed"],demandExtra=["utc_hour","utc_minute","utc_weekday","lag1_arrivals","rolling4_arrivals","label_available_at"];
const eta=[],tickets=[],demand=[],summary=[];
const read=(p)=>JSON.parse(readFileSync(join(out,p),"utf8"));
for(const run of manifest.runs){
 const s=read(run.snapshot);if(s.dataset_kind!=="SIMULATED"||s.workspace_id!==run.run_id||s.simulation.seed!==run.seed||s.until!==run.event_count||s.simulation.joined!==run.joined)throw Error("Manifest mismatch "+run.run_id);
 const a=analyze(s,{days:1}),meta=Object.fromEntries(extra.map(k=>[k,run[k]]));
 if(a.tickets.length!==run.joined||a.summary.completed!==run.states.COMPLETED||a.summary.no_show!==run.states.NO_SHOW||a.summary.cancelled!==run.states.CANCELLED||a.ml.length!==run.states.COMPLETED+run.states.IN_SERVICE)throw Error("Replay mismatch "+run.run_id);
 for(const r of a.ml){if(!r.label_available_at||r.wait_seconds<0||r.dataset_kind!=="SIMULATED")throw Error("Invalid feature row");eta.push({...r,...meta})}
 for(const r of a.tickets)tickets.push({...r,...meta});
 const prior=new Map();
 for(const r of a.demand){
  const t=Date.parse(r.bucket_start_utc),date=new Date(t),p=prior.get(r.service_id)??[];
  const history=p.filter(x=>x.at>=t-4*900000&&x.at<t);
  const lag=history.find(x=>x.at===t-900000)?.y??null;
  const rolling=history.length===4&&history.every((x,i)=>x.at===t-(4-i)*900000)?history.reduce((sum,x)=>sum+x.y,0)/4:null;
  demand.push({...r,...meta,utc_hour:date.getUTCHours(),utc_minute:date.getUTCMinutes(),utc_weekday:date.getUTCDay(),lag1_arrivals:lag,rolling4_arrivals:rolling,label_available_at:r.bucket_end_utc});
  prior.set(r.service_id,[...history,{at:t,y:r.arrivals}]);
 }
 summary.push({...meta,workspace_id:run.run_id,joined:a.summary.arrivals,started:a.summary.started,completed:a.summary.completed,cancelled:a.summary.cancelled,no_show:a.summary.no_show,unlabeled:a.quality.unlabeled_joins,mean_wait_seconds:a.summary.mean_wait_seconds,eta_rows:a.ml.length,demand_rows:a.demand.length});
}
mkdirSync(out,{recursive:true});
writeFileSync(join(out,"eta.csv"),csv(eta,[...extra,...COLUMNS.ml]));
writeFileSync(join(out,"tickets.csv"),csv(tickets,[...extra,...COLUMNS.tickets]));
writeFileSync(join(out,"demand.csv"),csv(demand,[...extra,...COLUMNS.demand,...demandExtra]));
writeFileSync(join(out,"run_summary.json"),JSON.stringify({dataset_kind:"SIMULATED",runs:summary},null,2)+"\n");
console.log("Replay validated "+summary.length+" scenarios; ETA="+eta.length+", ticket="+tickets.length+", demand="+demand.length);

