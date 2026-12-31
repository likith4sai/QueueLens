import assert from "node:assert/strict";import {createRequire} from "node:module";import {resolve} from "node:path";import {analyze,fetchSnapshot} from "../src/analytics.mjs";
const require=createRequire(import.meta.url),{Miniflare,convertV4MiniflareOptions}=require(process.env.QL_MINIFLARE??"miniflare");
const legacy=process.argv[2];if(!legacy)throw Error("Supply extracted Phase 1B src/worker.mjs as argument");
const root=resolve(".wrangler/phase2-migration-state");let mf;
function open(script){const o=convertV4MiniflareOptions({name:"queuelens-migration",modules:true,scriptPath:resolve(script),compatibilityDate:"2026-12-08",cf:false,bindings:{PHASE1A_LOCAL:"1"},durableObjects:{QUEUES:{className:"Workspace",useSQLite:true}}});o.resourcePersistencePath=root;return new Miniflare(o)}
const base="http://localhost/api/";
async function api(path,{auth,body}={}){const r=await mf.dispatchFetch(base+path,{method:body?"POST":"GET",headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});assert.ok(r.ok,await r.clone().text());return r.json()}
try{
 mf=open(legacy);const w=await api("workspaces",{body:{preset:"food"}}),p="w/"+w.id+"/",g=crypto.randomUUID()+crypto.randomUUID();
 const cmd=(action,fields={})=>api(p+"command",{auth:w.staff,body:{action,...fields,key:crypto.randomUUID()}});
 const j=await api(p+"join",{auth:g,body:{service_id:1}});await cmd("call",{counter_id:1});await cmd("start",{ticket:j.ticket.number});await cmd("complete",{ticket:j.ticket.number});
 const old=await api(p+"state",{auth:w.manager});assert.equal(old.revision,4);
 await mf.dispose();mf=open("src/worker.mjs");
 const read=()=>fetchSnapshot((after,until)=>api(p+"events?after="+after+(until===null?"":"&until="+until),{auth:w.manager}));
 const snap=await read();assert.equal(snap.until,5);assert.equal(snap.events.filter(e=>e.schema_version===1).length,4);assert.equal(snap.events.at(-1).type,"CONFIG_SNAPSHOT");
 const a=analyze(snap);assert.equal(a.summary.completed,1);assert.equal(a.ml.length,0);assert.equal(a.quality.ml_excluded_no_config,1);
 const w2=await cmd("issue",{service_id:1});await cmd("call",{counter_id:1});await cmd("start",{ticket:w2.ticket});await cmd("complete",{ticket:w2.ticket});
 const b=analyze(await read());assert.equal(b.summary.completed,2);assert.equal(b.ml.length,1);assert.equal(b.quality.legacy_events,4);
 await mf.dispose();mf=open("src/worker.mjs");const again=await read();assert.equal(again.events.filter(e=>e.type==="CONFIG_SNAPSHOT").length,1);
 console.log("PASS: exact Phase 1B database migrated without history loss; legacy labels excluded from ML, new events feature-complete, migration idempotent after restart.");
}finally{if(mf)await mf.dispose()}

