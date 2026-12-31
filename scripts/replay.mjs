import {readFileSync,mkdirSync,writeFileSync} from "node:fs";import {resolve,join} from "node:path";import {analyze,normalizeEvents,csv,COLUMNS} from "../src/analytics.mjs";
const [file,out="data/exports",window="7"]=process.argv.slice(2);if(!file){console.error("Usage: node scripts/replay.mjs SNAPSHOT.json [output-dir] [1|7|30]");process.exit(1)}
const snapshot=JSON.parse(readFileSync(resolve(file),"utf8"));const r=analyze(snapshot,{days:Number(window)});mkdirSync(resolve(out),{recursive:true});for(const kind of ["events","tickets","ml","demand"])writeFileSync(join(out,kind+".csv"),csv(r[kind],COLUMNS[kind]));
const {events,tickets,ml,demand,...report}=r;writeFileSync(join(out,"report.json"),JSON.stringify({...report,dataset_kind:snapshot.dataset_kind,workspace_id:snapshot.workspace_id},null,2));console.log("Validated revision "+r.until+"; "+r.ml.length+" ETA rows; "+r.demand.length+" demand rows. Output: "+resolve(out));



