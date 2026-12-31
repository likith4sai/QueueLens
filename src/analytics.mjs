import {workloadEstimate} from "./workload.mjs";
// QueueLens event transformation: pure, deterministic, usable in browser and Node.
export const EVENT_LIMIT=20000;
const CONFIG=new Set(["CONFIG_SNAPSHOT","SERVICE_CONFIG","COUNTER_CONFIG","COUNTER_OPEN","INTAKE","SERVICE_INTAKE","COUNTER_DRAIN"]);
const TYPES=new Set([...CONFIG,"JOIN","CALL","START","COMPLETE","CANCEL","NO_SHOW","RECALL","REQUEUE","TRANSFER"]);
const ROLES=new Set(["system","manager","staff","guest"]);
const id=x=>Number.isSafeInteger(x)&&x>0;
const time=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x?Date.parse(x):NaN;
const iso=x=>new Date(x).toISOString();
const need=(condition,message)=>{if(!condition)throw Error(message)};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const percentile=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.max(0,Math.ceil(p*s.length)-1)]};
const fmtMs=x=>Math.round(x)/1000;
function configOf(event){
 let c;try{c=JSON.parse(event.detail)}catch{throw Error("Invalid configuration JSON at revision "+event.revision)}
 need(c&&typeof c.accepting==="boolean"&&Array.isArray(c.services)&&Array.isArray(c.counters),"Invalid configuration at revision "+event.revision);
 const services=new Map(),counters=new Map();
 for(const s of c.services){need(id(s.id)&&!services.has(s.id)&&typeof s.name==="string"&&Number.isInteger(s.minutes)&&s.minutes>=1&&s.minutes<=120&&Number.isInteger(s.target)&&s.target>=1&&s.target<=240&&[0,1,true,false].includes(s.enabled),"Invalid service at revision "+event.revision);services.set(s.id,{...s,enabled:!!s.enabled})}
 for(const r of c.counters){need(id(r.id)&&!counters.has(r.id)&&typeof r.name==="string"&&Array.isArray(r.service_ids)&&r.service_ids.length&&r.service_ids.every(x=>services.has(x))&&[0,1,true,false].includes(r.enabled)&&[undefined,0,1,true,false].includes(r.draining)&&[undefined,0,1,true,false].includes(r.on_break),"Invalid counter at revision "+event.revision);counters.set(r.id,{...r,enabled:!!r.enabled})}
 return {accepting:c.accepting,services,counters};
}
export function normalizeEvents(input,until){
 need(Array.isArray(input)&&Number.isSafeInteger(until)&&until>=0,"Invalid event snapshot");
 need(input.length<=EVENT_LIMIT,"Event snapshot exceeds local replay limit");
 const unique=new Map();let duplicates=0;
 for(const e of input){
  need(e&&id(e.revision)&&e.revision<=until,"Invalid event revision");
  if(unique.has(e.revision)){need(JSON.stringify(unique.get(e.revision))===JSON.stringify(e),"Conflicting duplicate revision "+e.revision);duplicates++;continue}
  unique.set(e.revision,e);
 }
 const events=[...unique.values()].sort((a,b)=>a.revision-b.revision);need(events.length===until,"Event gap or incomplete snapshot");
 let last=-Infinity;
 for(let i=0;i<events.length;i++){
  const e=events[i];need(e.revision===i+1,"Missing revision "+(i+1));
  need([1,2,3].includes(e.schema_version)&&TYPES.has(e.type)&&ROLES.has(e.actor),"Unsupported event at revision "+e.revision);
  const ts=time(e.at);need(Number.isFinite(ts)&&ts>=last,"Invalid or non-monotonic timestamp at revision "+e.revision);last=ts;
 }
 return {events,duplicates};
}
export async function fetchSnapshot(fetchPage){
 let events=[],after=0,until=null,asOf=null,workspace=null,kind=null;
 for(let n=0;n<Math.ceil(EVENT_LIMIT/500)+2;n++){
  const p=await fetchPage(after,until);
  need(p&&["LOCAL_DEMO","PILOT_OPERATIONAL"].includes(p.dataset_kind)&&typeof p.workspace_id==="string"&&Array.isArray(p.events)&&p.events.length<=500&&Number.isSafeInteger(p.until)&&Number.isSafeInteger(p.next),"Invalid event page");
  if(until===null){until=p.until;asOf=p.as_of;workspace=p.workspace_id;kind=p.dataset_kind;need(until<=EVENT_LIMIT,"Too many events for local replay (limit "+EVENT_LIMIT+"). Export paging support required before expanding the demo.")}
  need(p.until===until&&p.workspace_id===workspace&&p.dataset_kind===kind&&p.next>=after&&p.next<=until,"Snapshot revision changed");
  need(p.events.length===p.next-after,"Incomplete or non-contiguous page");
  events.push(...p.events);after=p.next;
  if(p.done){need(after===until,"Premature end of event stream");return {dataset_kind:kind,workspace_id:workspace,until,as_of:asOf,events}}
  need(p.events.length>0&&after<until,"Event paging made no progress");
 }
 throw Error("Event page limit exceeded");
}
export function analyze(snapshot,{days=7}={}){
 need(["LOCAL_DEMO","PILOT_OPERATIONAL","SIMULATED"].includes(snapshot?.dataset_kind)&&typeof snapshot.workspace_id==="string"&&snapshot.workspace_id.length>0,"Unsupported or missing data provenance");
 const identity={dataset_kind:snapshot.dataset_kind,workspace_id:snapshot.workspace_id};
 need([1,7,30].includes(days),"Choose a supported time window");
 const {events,duplicates}=normalizeEvents(snapshot.events,snapshot.until);
 const end=time(snapshot.as_of),from=end-days*86400000;need(Number.isFinite(end),"Invalid snapshot time");
 if(events.length)need(time(events.at(-1).at)<=end,"Event newer than snapshot");
 let cfg=null,coverage=null,last=events.length?time(events[0].at):end,legacy=0,missingConfig=0;
 const tickets=new Map(),waiting=new Map(),occupied=new Map(),serviceNames=new Map(),counterNames=new Map(),util=new Map(),arrivalTimes=new Map(),completionTimes=new Map(),configHistory=[];
 const range=t=>t>=from&&t<=end;
 const push=(m,k,t)=>{if(!m.has(k))m.set(k,{arr:[],head:0});m.get(k).arr.push(t)};
 const recent=(m,k,t)=>{const q=m.get(k);if(!q)return 0;while(q.head<q.arr.length&&q.arr[q.head]<t-900000)q.head++;return q.arr.length-q.head};
 function integrate(a,b){
  const elapsed=Math.max(0,Math.min(b,end)-Math.max(a,from));
  if(!elapsed||!cfg)return;
  for(const c of cfg.counters.values()){
   if(!util.has(c.id))util.set(c.id,{counter_id:c.id,name:c.name,enabled_ms:0,service_ms:0,reserved_ms:0});
   const u=util.get(c.id);u.name=c.name;
   if(c.enabled){u.enabled_ms+=elapsed;const t=occupied.get(c.id);if(t?.status==="IN_SERVICE")u.service_ms+=elapsed;else if(t?.status==="CALLED")u.reserved_ms+=elapsed}
  }
 }
 for(const e of events){
  const t=time(e.at),msg=" at revision "+e.revision;integrate(last,t);last=t;
  if(e.schema_version===1)legacy++;
  if(CONFIG.has(e.type)){
   if(e.schema_version>=2){
    cfg=configOf(e);if(coverage===null)coverage=t;configHistory.push({at:t,cfg});
    for(const s of cfg.services.values())serviceNames.set(s.id,s.name);
    for(const c of cfg.counters.values())counterNames.set(c.id,c.name);
   }
   continue;
  }
  need(id(e.ticket)&&id(e.service),"Invalid ticket/service reference"+msg);
  if(e.type==="JOIN"){
   need(!tickets.has(e.ticket)&&e.counter==null,"Duplicate or invalid join"+msg);
   let source=e.actor==="guest"?"VIRTUAL":"WALK_IN";
   if(e.schema_version>=2){let d;try{d=JSON.parse(e.detail)}catch{throw Error("Invalid join payload"+msg)}need(["VIRTUAL","WALK_IN"].includes(d?.source)&&d.source===source,"Invalid join source"+msg);source=d.source}
   let features=null,target=null;
   if(cfg){
    const s=cfg.services.get(e.service);need(s?.enabled&&cfg.accepting,"Join while service/intake disabled"+msg);
    const compatible=[...cfg.counters.values()].filter(c=>c.enabled&&!c.draining&&c.service_ids.includes(e.service)),idle=compatible.filter(c=>!occupied.has(c.id)).length;
    const ahead=[...waiting.values()].filter(x=>x.service_id===e.service).length;
    const workload=workloadEstimate(cfg,waiting,occupied,e.service,t); target=s.target;features={ticket_number:e.ticket,join_revision:e.revision,joined_at:e.at,service_id:e.service,source,utc_hour:new Date(t).getUTCHours(),utc_weekday:new Date(t).getUTCDay(),waiting_total:waiting.size,waiting_service:ahead,compatible_open:compatible.length,compatible_idle:idle,compatible_busy:compatible.length-idle,configured_service_minutes:s.minutes,target_wait_minutes:s.target,arrivals_service_prev_15m:recent(arrivalTimes,e.service,t),completions_service_prev_15m:recent(completionTimes,e.service,t),compatible_remaining_work_minutes:workload.remaining,workload_wait_minutes:workload.wait,baseline_wait_minutes:compatible.length?(ahead<idle?0:Math.ceil((ahead-idle+1)*s.minutes/compatible.length)):null};
   }else missingConfig++;
   const ticket={ticket_number:e.ticket,service_id:e.service,initial_service_id:e.service,exception_count:0,source,status:"WAITING",joined_at:e.at,called_at:null,started_at:null,ended_at:null,counter_id:null,features,target};
   tickets.set(e.ticket,ticket);waiting.set(e.ticket,ticket);push(arrivalTimes,e.service,t);continue;
  }
  if(["RECALL","REQUEUE","TRANSFER"].includes(e.type)){
   const x=tickets.get(e.ticket);need(e.schema_version===3&&x&&["manager","staff"].includes(e.actor),"Invalid exception"+msg);
   if(e.type==="RECALL"){need(x.status==="CALLED"&&x.counter_id===e.counter&&x.service_id===e.service,"Invalid recall"+msg);x.called_at=e.at;x.exception_count++;continue}
   let detail;try{detail=JSON.parse(e.detail)}catch{throw Error("Invalid move payload"+msg)}
   need(["WAITING","CALLED"].includes(x.status)&&x.status===detail.from_status&&x.counter_id===e.counter&&x.service_id===detail.from_service&&e.service===detail.to_service&&detail.queue_order===e.revision,"Invalid move lineage"+msg);
   need(e.type==="REQUEUE"?x.status==="CALLED"&&e.service===x.service_id:e.service!==x.service_id&&cfg?.services.get(e.service)?.enabled&&[...cfg.counters.values()].some(c=>c.enabled&&!c.draining&&c.service_ids.includes(e.service)),"Invalid move destination"+msg);
   if(x.counter_id!==null)occupied.delete(x.counter_id);
   waiting.delete(e.ticket);x.status="WAITING";x.counter_id=null;x.called_at=null;x.service_id=e.service;x.exception_count++;x.target=null;waiting.set(e.ticket,x);continue;
  }
  const x=tickets.get(e.ticket);need(x&&x.service_id===e.service,"Missing ticket or mismatched service"+msg);
  if(e.type==="CALL"){
   need(x.status==="WAITING"&&id(e.counter)&&!occupied.has(e.counter),"Invalid or duplicate assignment"+msg);
   if(cfg){const c=cfg.counters.get(e.counter);need(c?.enabled&&!c.draining&&c.service_ids.includes(e.service),"Incompatible or closed counter"+msg)}
   x.status="CALLED";x.counter_id=e.counter;x.called_at=e.at;waiting.delete(e.ticket);occupied.set(e.counter,x);
  }else if(e.type==="START"){
   need(x.status==="CALLED"&&e.counter===x.counter_id,"Invalid start"+msg);x.status="IN_SERVICE";x.started_at=e.at;
  }else{
   const ok=e.type==="COMPLETE"?x.status==="IN_SERVICE":e.type==="NO_SHOW"?x.status==="CALLED":["WAITING","CALLED"].includes(x.status);
   need(ok&&e.counter===x.counter_id,"Invalid terminal transition"+msg);
   x.status=e.type==="COMPLETE"?"COMPLETED":e.type==="CANCEL"?"CANCELLED":"NO_SHOW";x.ended_at=e.at;waiting.delete(e.ticket);
   if(x.counter_id!==null)occupied.delete(x.counter_id);
   if(e.type==="COMPLETE")push(completionTimes,e.service,t);
  }
 }
 integrate(last,end);
 const rows=[...tickets.values()].map(x=>({...x,service_name:serviceNames.get(x.service_id)??"Service "+x.service_id,counter_name:x.counter_id===null?null:counterNames.get(x.counter_id)??"Counter "+x.counter_id,wait_seconds:x.started_at?fmtMs(time(x.started_at)-time(x.joined_at)):null,service_seconds:x.status==="COMPLETED"?fmtMs(time(x.ended_at)-time(x.started_at)):null}));
 const cohort=rows.filter(x=>range(time(x.joined_at))),started=rows.filter(x=>x.started_at&&range(time(x.started_at))),completed=rows.filter(x=>x.status==="COMPLETED"&&range(time(x.ended_at))),canceled=rows.filter(x=>x.status==="CANCELLED"&&range(time(x.ended_at))),noShow=rows.filter(x=>x.status==="NO_SHOW"&&range(time(x.ended_at)));
 const abandoned=cohort.filter(x=>["CANCELLED","NO_SHOW"].includes(x.status)).length,resolved=cohort.filter(x=>x.started_at||["CANCELLED","NO_SHOW"].includes(x.status)).length;
 const sla=started.filter(x=>x.target!==null),waits=started.map(x=>x.wait_seconds),durations=completed.map(x=>x.service_seconds);
 const summary={arrivals:cohort.length,started:started.length,completed:completed.length,cancelled:canceled.length,no_show:noShow.length,pending:cohort.length-resolved,abandoned,resolved,abandonment_proxy:resolved?abandoned/resolved:null,mean_wait_seconds:mean(waits),p50_wait_seconds:percentile(waits,0.5),p90_wait_seconds:percentile(waits,0.9),mean_service_seconds:mean(durations),wait_samples:waits.length,service_samples:durations.length,sla_samples:sla.length,sla_met:sla.filter(x=>x.wait_seconds<=x.target*60).length};
 const byService=[...new Set([...serviceNames.keys(),...rows.map(x=>x.service_id)])].sort((a,b)=>a-b).map(s=>{const a=cohort.filter(x=>x.initial_service_id===s),b=started.filter(x=>x.service_id===s),c=completed.filter(x=>x.service_id===s);return {service_id:s,name:serviceNames.get(s)??"Service "+s,arrivals:a.length,started:b.length,completed:c.length,mean_wait_seconds:mean(b.map(x=>x.wait_seconds)),mean_service_seconds:mean(c.map(x=>x.service_seconds))}});
 const counters=[...new Set([...counterNames.keys(),...util.keys()])].sort((a,b)=>a-b).map(i=>{const u=util.get(i)??{counter_id:i,name:counterNames.get(i),enabled_ms:0,service_ms:0,reserved_ms:0};return {...u,name:counterNames.get(i)??u.name,enabled_seconds:fmtMs(u.enabled_ms),service_seconds:fmtMs(u.service_ms),reserved_seconds:fmtMs(u.reserved_ms),utilization:u.enabled_ms?u.service_ms/u.enabled_ms:null}});
 const ml=cohort.filter(x=>x.features&&x.started_at&&!x.exception_count).map(x=>({...identity,...x.features,label_available_at:x.started_at,wait_seconds:x.wait_seconds}));
 // UTC demand intervals: only fully observed 15-minute buckets with a service continuously enabled.
 const demand=[];if(coverage!==null){
  const first=Math.ceil(Math.max(from,coverage)/900000)*900000,lastBucket=Math.floor(end/900000)*900000;
  let j=0,cur=null;const counts=new Map();for(const x of cohort){const k=Math.floor(time(x.joined_at)/900000)*900000+":"+x.service_id;counts.set(k,(counts.get(k)||0)+1)}
  for(let at=first;at<lastBucket;at+=900000){
   while(j<configHistory.length&&configHistory[j].at<=at)cur=configHistory[j++].cfg;
   if(!cur||!cur.accepting)continue;
   const enabled=[...cur.services.values()].filter(s=>s.enabled).map(s=>s.id);
   let k=j;while(k<configHistory.length&&configHistory[k].at<at+900000){const c=configHistory[k++].cfg;if(!c.accepting){enabled.length=0;break}for(let i=enabled.length-1;i>=0;i--)if(!c.services.get(enabled[i])?.enabled)enabled.splice(i,1)}
   for(const s of enabled)demand.push({...identity,bucket_start_utc:iso(at),bucket_end_utc:iso(at+900000),service_id:s,arrivals:counts.get(at+":"+s)||0});
  }
 }
 const step=days===1?3600000:86400000,trend=[],obs=events.length?Math.max(from,time(events[0].at)):end;
 for(let at=Math.floor(obs/step)*step;at<=end;at+=step){
  const lo=Math.max(at,from),hi=at+step;trend.push({start:iso(at),arrivals:cohort.filter(x=>time(x.joined_at)>=lo&&time(x.joined_at)<hi).length,completed:completed.filter(x=>time(x.ended_at)>=lo&&time(x.ended_at)<hi).length});
 }
 // Forecast the current bucket from its start, only for services continuously
 // accepting from that boundary through this revision-pinned snapshot.
 const bucketStart=Math.floor(end/900000)*900000;
 const atStart=configHistory.filter(x=>x.at<=bucketStart).at(-1)?.cfg;
 let forecastServices=atStart?.accepting?[...atStart.services.values()].filter(s=>s.enabled).map(s=>({service_id:s.id,name:s.name})):[];
 for(const h of configHistory.filter(x=>x.at>bucketStart&&x.at<=end)){
  if(!h.cfg.accepting){forecastServices=[];break}
  forecastServices=forecastServices.filter(s=>h.cfg.services.get(s.service_id)?.enabled);
 }
 const forecast_context={bucket_start_utc:iso(bucketStart),services:forecastServices};
 return {forecast_context,summary,byService,counters,trend,tickets:cohort.map(x=>({...identity,...x})),ml,demand,events:events.map(e=>({...identity,...e})),quality:{schema_versions:[...new Set(events.map(e=>e.schema_version))],record_count:events.length,duplicates_removed:duplicates,legacy_events:legacy,joins_without_configuration:missingConfig,configuration_observed_since:coverage===null?null:iso(coverage),observation_since:events.length?events[0].at:null,ml_rows:ml.length,joins_in_window:cohort.length,unlabeled_joins:cohort.filter(x=>!x.started_at).length,ml_excluded_exceptions:cohort.filter(x=>x.started_at&&x.exception_count).length,ml_excluded_no_config:cohort.filter(x=>x.started_at&&!x.features).length},from:iso(from),as_of:snapshot.as_of,until:snapshot.until,days};
}
const csvCell=v=>{if(v===null||v===undefined)return "";let s=typeof v==="object"?JSON.stringify(v):String(v);if(typeof v==="string"&&/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export function csv(rows,columns){return columns.join(",")+"\r\n"+rows.map(r=>columns.map(k=>csvCell(r[k])).join(",")).join("\r\n")+(rows.length?"\r\n":"")}
export const COLUMNS={
 events:["dataset_kind","workspace_id","revision","schema_version","type","actor","ticket","counter","service","at","detail"],
 tickets:["dataset_kind","workspace_id","ticket_number","service_id","initial_service_id","exception_count","service_name","counter_id","counter_name","source","status","joined_at","called_at","started_at","ended_at","wait_seconds","service_seconds"],
 ml:["dataset_kind","workspace_id","ticket_number","join_revision","joined_at","service_id","source","utc_hour","utc_weekday","waiting_total","waiting_service","compatible_open","compatible_idle","compatible_busy","configured_service_minutes","target_wait_minutes","arrivals_service_prev_15m","completions_service_prev_15m","baseline_wait_minutes","compatible_remaining_work_minutes","workload_wait_minutes","label_available_at","wait_seconds"],
 demand:["dataset_kind","workspace_id","bucket_start_utc","bucket_end_utc","service_id","arrivals"]
};




