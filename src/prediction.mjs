/* Portable inference. Models are generated offline; no external API or ML runtime. */
export function score(artifact,row,{requireRange=true}={}){
 if(!artifact?.features||!artifact.model)return {value:null,reason:"model unavailable"};
 const x=artifact.features.map(k=>row[k]);
 if(x.some(v=>typeof v!=="number"||!Number.isFinite(v)||v<0))return {value:null,reason:"insufficient features"};
 if(artifact.target==="wait_seconds"&&(row.compatible_open<1||row.configured_service_minutes<1))return {value:null,reason:"no compatible counter"};
 const supported=x.every((v,j)=>v>=artifact.train_min[j]-1e-9&&v<=artifact.train_max[j]+1e-9);
 if(requireRange&&!supported)return {value:null,reason:"outside training feature ranges",supported};
 const m=artifact.model;let y=m.intercept;
 if(m.kind==="ridge"){
  for(let j=0;j<x.length;j++)y+=(x[j]-m.mean[j])/m.scale[j]*m.coef[j];
  if(m.log_target)y=Math.expm1(Math.min(y,20));
 }else if(m.kind==="boost"){
  for(const root of m.trees){let n=root;while(n.value===undefined)n=x[n.feature]<=n.threshold?n.left:n.right;y+=m.rate*n.value}
 }else return {value:null,reason:"unknown model"};
 return Number.isFinite(y)?{value:Math.max(0,y),supported}:{value:null,reason:"non-finite result"};
}
/* Point-in-time demand features. The target is the current UTC bucket, defined
   by its start. Only complete, contiguous preceding buckets enter prediction. */
export function demandInputs(report){
 const ctx=report.forecast_context;if(!ctx)return [];
 const at=Date.parse(ctx.bucket_start_utc),by=new Map();
 for(const b of report.demand)by.set(b.service_id+":"+Date.parse(b.bucket_start_utc),b.arrivals);
 return ctx.services.map(s=>{
  const prior=[4,3,2,1].map(i=>by.get(s.service_id+":"+(at-i*900000)));
  const ready=prior.every(v=>Number.isFinite(v)&&v>=0);
  return {...s,bucket_start_utc:ctx.bucket_start_utc,bucket_end_utc:new Date(at+900000).toISOString(),lag1_arrivals:ready?prior[3]:null,rolling4_arrivals:ready?prior.reduce((a,b)=>a+b,0)/4:null};
 });
}
