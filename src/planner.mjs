/* Browser planning adaptation of research/simulate.py (QueueLens original).
 * Exogenous jobs are generated once per seed and replayed under two layouts.
 * Discrete event times in integer ms, oldest compatible waiting ticket,
 * deterministic counter order, no changes to locked Python research artifacts.
 */
export const MIN=60000, HOUR=60*MIN;
export const ENGINE="queuelens-planner-v1";
const check=(v,msg)=>{if(!v)throw Error(msg)};
const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const integer=(v,min,max)=>Number.isInteger(v)&&finite(v,min,max);
const states=["WAITING","CALLED","IN_SERVICE","COMPLETED","CANCELLED","NO_SHOW"];
export function validatePlan(p){
 check(p&&Array.isArray(p.services)&&p.services.length>=1&&p.services.length<=12,"Choose 1–12 services.");
 check(integer(p.hours,1,6)&&integer(p.replicates,3,12)&&integer(p.seed,1,2147483647),"Hours: 1–6; runs: 3–12; seed: positive integer.");
 check(finite(p.cv,0,1.5)&&finite(p.noShow,0,30),"Variability: 0–1.5; no-show: 0–30%.");
 const ids=new Set();
 for(const s of p.services){check(integer(s.id,1,Number.MAX_SAFE_INTEGER)&&!ids.has(s.id)&&typeof s.name==="string"&&s.name.length<=100&&finite(s.rate,0,120)&&finite(s.minutes,1,120)&&finite(s.target,1,240)&&finite(s.patience,1,240),"Invalid service assumptions.");ids.add(s.id)}
 const total=p.services.reduce((a,s)=>a+s.rate,0);check(total>0&&total<=240,"Total arrivals must be above zero and at most 240 per hour.");
 for(const k of ["baseline","alternative"]){check(Array.isArray(p[k])&&p[k].length<=12,"Use at most 12 counters in each layout.");const names=new Set();for(const c of p[k]){check(typeof c.name==="string"&&c.name.length>0&&c.name.length<=100&&!names.has(c.name)&&Array.isArray(c.skills)&&c.skills.length>=1&&new Set(c.skills).size===c.skills.length&&c.skills.every(i=>ids.has(i)),"Counter names must be unique and each counter needs valid skills.");names.add(c.name)}}
 return p;
}
function rng(seed){let n=seed>>>0;return ()=>{n=(n+0x6D2B79F5)>>>0;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^(t>>>14))>>>0)/4294967296}}
/* Mulberry32 uniform [0,1); clamp endpoints before log. */
const uniform=r=>Math.max(1e-12,Math.min(1-1e-12,r()));
const normal=r=>Math.sqrt(-2*Math.log(uniform(r)))*Math.cos(2*Math.PI*uniform(r));
const lognormal=(r,mean,cv)=>Math.max(1,Math.round(Math.exp(Math.log(mean)-Math.log1p(cv*cv)/2+Math.sqrt(Math.log1p(cv*cv))*normal(r))*MIN));
export function generateJobs(p,seed){
 const arr=rng(seed+1000003),mix=rng(seed+2000003),duration=rng(seed+3000003),patience=rng(seed+4000003),response=rng(seed+5000003);
 const rate=p.services.reduce((a,s)=>a+s.rate,0),jobs=[];let at=0;
 for(;;){at+=Math.max(1,Math.round(-Math.log(uniform(arr))*HOUR/rate));if(at>=p.hours*HOUR)break;
  let x=uniform(mix)*rate;const s=p.services.find(s=>(x-=s.rate)<0)??p.services.filter(s=>s.rate>0).at(-1);
  jobs.push({id:jobs.length+1,at,service:s.id,duration:lognormal(duration,s.minutes,p.cv),patience:lognormal(patience,s.patience,.7),delay:5000+Math.floor(uniform(response)*25001),noShow:uniform(response)<p.noShow/100});
  check(jobs.length<=3000,"Generated cohort exceeds safe simulation bound; reduce horizon or demand.");
 }
 return jobs;
}
class Heap{
 a=[];
 less(x,y){return x.at<y.at||x.at===y.at&&(x.priority<y.priority||x.priority===y.priority&&x.seq<y.seq)}
 push(x){const a=this.a;let i=a.length;a.push(x);while(i){const j=(i-1)>>1;if(!this.less(a[i],a[j]))break;[a[i],a[j]]=[a[j],a[i]];i=j}}
 pop(){const a=this.a,x=a[0],last=a.pop();if(a.length){a[0]=last;let i=0;while(true){let j=i*2+1;if(j>=a.length)break;if(j+1<a.length&&this.less(a[j+1],a[j]))j++;if(!this.less(a[j],a[i]))break;[a[i],a[j]]=[a[j],a[i]];i=j}}return x}
 peek(){return this.a[0]}
}
export function replay(p,layout,jobs){
 const end=p.hours*HOUR,queue=new Heap(),waiting=new Map(),occupied=new Map(),tickets=new Map(),blocked=[],services=new Map(p.services.map(s=>[s.id,s]));let seq=0,now=0,peak=0,blockedNoCounter=0,blockedCapacity=0;
 const schedule=(at,priority,kind,id)=>queue.push({at,priority,seq:++seq,kind,id});
 for(const j of jobs)schedule(j.at,4,"arrival",j.id);
 const byId=new Map(jobs.map(j=>[j.id,j]));
 function assign(){for(const [i,c] of layout.entries()){if(occupied.has(i))continue;const t=[...waiting.values()].find(t=>c.skills.includes(t.service));if(!t)continue;waiting.delete(t.id);t.status="CALLED";t.counter=i;t.called=now;occupied.set(i,t);schedule(now+t.delay,1,t.noShow?"no_show":"start",t.id)}}
 while(queue.peek()&&queue.peek().at<=end){
  now=queue.peek().at;
  while(queue.peek()?.at===now){
   const e=queue.pop();
   if(e.kind==="arrival"){
    const j=byId.get(e.id);
    // Reflect live admission control when no compatible counter is planned.
    if(!layout.some(c=>c.skills.includes(j.service))){blocked.push(j);blockedNoCounter++;continue}
    if(waiting.size+occupied.size>=200){blocked.push(j);blockedCapacity++;continue}
    const t={...j,status:"WAITING",counter:null,started:null,ended:null};tickets.set(t.id,t);waiting.set(t.id,t);peak=Math.max(peak,waiting.size);
    if(j.patience!==null)schedule(now+j.patience,2,"abandon",j.id);
   }else{
    const t=tickets.get(e.id);
    if(e.kind==="abandon"){if(t.status==="WAITING"){waiting.delete(t.id);t.status="CANCELLED";t.ended=now}}
    else if(e.kind==="start"){check(t.status==="CALLED","Invalid simulation start");t.status="IN_SERVICE";t.started=now;schedule(now+t.duration,0,"complete",t.id)}
    else if(e.kind==="complete"||e.kind==="no_show"){check(t.status===(e.kind==="complete"?"IN_SERVICE":"CALLED"),"Invalid simulation terminal");t.status=e.kind==="complete"?"COMPLETED":"NO_SHOW";t.ended=now;occupied.delete(t.counter)}
   }
  }
  assign();
 }
 const rows=[...tickets.values()],counts=Object.fromEntries(states.map(s=>[s,rows.filter(t=>t.status===s).length]));
 const waits=rows.filter(t=>t.started!==null).map(t=>(t.started-t.at)/MIN);
 const met=t=>t.started!==null&&t.started-t.at<=services.get(t.service).target*MIN;
 const service=p.services.map(s=>({id:s.id,name:s.name,attempts:jobs.filter(j=>j.service===s.id).length,blocked:blocked.filter(j=>j.service===s.id).length,met:rows.filter(t=>t.service===s.id&&met(t)).length,completed:rows.filter(t=>t.service===s.id&&t.status==="COMPLETED").length}));
 const servingMinutes=rows.reduce((sum,t)=>sum+(t.started===null?0:Math.min(t.duration,end-t.started)/MIN),0);
 check(jobs.length===blocked.length+Object.values(counts).reduce((a,b)=>a+b,0),"Simulation conservation failure");
 return {attempts:jobs.length,blocked:blocked.length,blockedNoCounter,blockedCapacity,joined:rows.length,counts,met:rows.filter(met).length,waits,service,servingMinutes,staffHours:layout.length*p.hours,peak,tickets:rows.map(t=>({id:t.id,service:t.service,status:t.status,called:t.called??null,started:t.started,ended:t.ended,counter:t.counter===null?null:t.counter+1}))};
}
function aggregate(runs){
 const sum=k=>runs.reduce((n,r)=>n+r[k],0),attempts=sum("attempts"),counts=Object.fromEntries(states.map(s=>[s,runs.reduce((n,r)=>n+r.counts[s],0)])),waits=runs.flatMap(r=>r.waits).sort((a,b)=>a-b),rate=(x,n)=>n?x/n:null,staff=sum("staffHours");
 return {attempts,joined:sum("joined"),blocked:sum("blocked"),blockedNoCounter:sum("blockedNoCounter"),blockedCapacity:sum("blockedCapacity"),counts,met:sum("met"),targetRate:rate(sum("met"),attempts),completionRate:rate(counts.COMPLETED,attempts),cancelRate:rate(counts.CANCELLED,attempts),noShowRate:rate(counts.NO_SHOW,attempts),pendingRate:rate(counts.WAITING+counts.CALLED+counts.IN_SERVICE,attempts),meanWait:waits.length?waits.reduce((a,b)=>a+b,0)/waits.length:null,p90Wait:waits.length?waits[Math.ceil(waits.length*.9)-1]:null,staffHoursPerRun:staff/runs.length,utilization:rate(sum("servingMinutes"),staff*60),meanPeak:sum("peak")/runs.length,service:runs[0].service.map((s,i)=>{const n=runs.reduce((v,r)=>v+r.service[i].attempts,0),m=runs.reduce((v,r)=>v+r.service[i].met,0);return {id:s.id,name:s.name,attempts:n,targetRate:rate(m,n)}})};
}
export function comparePlan(p){
 validatePlan(p);const base=[],alt=[],paired=[];
 for(let i=0;i<p.replicates;i++){const seed=(p.seed+i*7919)>>>0,jobs=generateJobs(p,seed),a=replay(p,p.baseline,jobs),b=replay(p,p.alternative,jobs);base.push(a);alt.push(b);paired.push({seed,attempts:jobs.length,baselineMet:a.met,alternativeMet:b.met,baselineCompleted:a.counts.COMPLETED,alternativeCompleted:b.counts.COMPLETED,delta:jobs.length?(b.met-a.met)/jobs.length:null})}
 const baseline=aggregate(base),alternative=aggregate(alt),deltas=paired.map(x=>x.delta).filter(x=>x!==null);
 const gain=baseline.targetRate===null?null:alternative.targetRate-baseline.targetRate;
 const serviceGuard=baseline.service.every((s,i)=>s.attempts===0||alternative.service[i].targetRate>=s.targetRate-.05);
 const completionGuard=baseline.completionRate!==null&&alternative.completionRate>=baseline.completionRate-.02;
 const consistent=deltas.length===p.replicates&&deltas.every(x=>x>=0);
 const promising=gain!==null&&gain>=.02&&consistent&&completionGuard&&serviceGuard;
 return {dataset_kind:"SIMULATED",engine:ENGINE,assumptions:p,baseline,alternative,paired,deltaRange:deltas.length?[Math.min(...deltas),Math.max(...deltas)]:null,checks:{gainAtLeast2pp:gain!==null&&gain>=.02,nonnegativeEveryRun:consistent,completionGuard,serviceGuard},interpretation:promising?"Promising under these assumptions — review staffing cost and pilot before changing operations.":"No consistent improvement under these assumptions; retain current plan or explore another alternative."};
}


export function applyAdmissionHistory(plan,report,snap){
 return {...plan,demandSource:"Observed admitted arrivals where sufficient; illustrative/manual otherwise",history:{revision:snap.until,asOf:snap.as_of,days:7},services:plan.services.map(s=>{const buckets=report.demand.filter(r=>r.service_id===s.id);if(buckets.length<4)return {...s,rateSource:s.rateSource+" (insufficient history)"};const estimate=Math.round(buckets.reduce((n,r)=>n+r.arrivals,0)*4/buckets.length*10)/10;return {...s,rate:Math.min(120,estimate),rateSource:"Observed "+buckets.length+" intervals"+(estimate>120?" (capped at 120)":"")}})};
}
