/* Snapshot-based bottleneck signals; descriptive, not causal inference. */
export function bottlenecks(state,now=Date.now()){
 if(!state?.counts||!Array.isArray(state.active))return [];
 const busy=new Set(state.active.filter(t=>["CALLED","IN_SERVICE"].includes(t.status)).map(t=>t.counter_id));
 return state.services.filter(s=>s.enabled||state.active.some(t=>t.service_id===s.id&&t.status==="WAITING")).map(s=>{
  const waiting=state.active.filter(t=>t.status==="WAITING"&&t.service_id===s.id);
  const compatible=state.counters.filter(c=>c.enabled&&!c.draining&&c.service_ids.includes(s.id));
  const idle=compatible.filter(c=>!busy.has(c.id)).length;
  const ages=waiting.map(t=>Math.max(0,(now-Date.parse(t.joined_at))/60000)).filter(Number.isFinite);
  const oldest=ages.length?Math.max(...ages):null,overdue=ages.filter(x=>x>s.target).length;
  let status="Clear",action="Monitor flow.",rank=0;
  if(waiting.length&&!compatible.length){status="No compatible counter";action="Review counter availability and trained staff eligibility.";rank=4}
  else if(overdue){status="Wait target exceeded";action=idle?"Check idle compatible staff and call next when ready.":"Review workload and available qualified staffing.";rank=3}
  else if(waiting.length&&!idle){status="Capacity pressure";action="Check busy counter workload; compare staffing scenarios.";rank=2}
  else if(waiting.length&&idle){status="Idle eligible capacity";action="Check whether staff can call the next eligible ticket.";rank=1}
  return {service_id:s.id,name:s.name,waiting:waiting.length,compatible:compatible.length,idle,oldest,overdue,target:s.target,status,action,rank};
 }).sort((a,b)=>b.rank-a.rank||b.waiting-a.waiting||a.service_id-b.service_id);
}
