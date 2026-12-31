// Deterministic conditional workload estimate using only information known at JOIN.
export function workloadEstimate(cfg,waiting,occupied,serviceId,now){
 const candidates=[...cfg.counters.values()].filter(c=>c.enabled&&!c.draining).sort((a,b)=>a.id-b.id);
 if(!candidates.some(c=>c.service_ids.includes(serviceId)))return {wait:null,remaining:null};
 const slots=candidates.map(c=>{
  const t=occupied.get(c.id);let available=0;
  if(t){const duration=cfg.services.get(t.service_id)?.minutes??5;const elapsed=t.started_at?Math.max(0,(now-Date.parse(t.started_at))/60000):0;available=t.status==="IN_SERVICE"?Math.max(duration*.25,duration-elapsed):duration}
  return {...c,available};
 });
 const remaining=slots.filter(c=>c.service_ids.includes(serviceId)).reduce((a,c)=>a+c.available,0);
 const backlog=[...waiting.values()].map(x=>({service_id:x.service_id,target:false}));backlog.push({service_id:serviceId,target:true});
 // Pick the earliest available counter with a compatible queued customer, then oldest compatible ticket.
 while(backlog.length){
  let choice=null,index=-1;
  for(const c of slots){const i=backlog.findIndex(x=>c.service_ids.includes(x.service_id));if(i!==-1&&(!choice||c.available<choice.available||(c.available===choice.available&&c.id<choice.id))){choice=c;index=i}}
  if(!choice)break;
  const item=backlog.splice(index,1)[0];if(item.target)return {wait:Math.round(choice.available*10000)/10000,remaining:Math.round(remaining*10000)/10000};
  choice.available+=cfg.services.get(item.service_id)?.minutes??5;
 }
 return {wait:null,remaining:Math.round(remaining*10000)/10000};
}

