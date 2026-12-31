/* Test-only fixture entrypoint, never configured in wrangler.jsonc. */
import worker,{Workspace as Base,ReleaseGate} from "../src/worker.mjs";
import {json} from "../src/access.mjs";
export {ReleaseGate};
export class Workspace extends Base{
 async fetch(req){
  const u=new URL(req.url);if(u.pathname!=="/fixture")return super.fetch(req);
  const b=await req.json();
  if(b.action==="expire"){
   this.sql.exec("UPDATE ql_ticket SET ended_at=? WHERE number=?",new Date(Date.now()-31*86400000).toISOString(),b.ticket);
   this.sql.exec("DELETE FROM ql_maintenance");return json({ok:true});
  }
  if(b.action==="near_limit"){this.sql.exec("UPDATE ql_workspace SET revision=19000");return json({ok:true})}
  if(b.action==="rate"){this.sql.exec("INSERT INTO ql_rate VALUES (?, ?, ?) ON CONFLICT(bucket) DO UPDATE SET minute=excluded.minute,n=excluded.n",b.bucket,Math.floor(Date.now()/60000),b.n);return json({ok:true})}
  if(b.action==="inspect")return json({guests:this.one("SELECT count(*) n FROM ql_guest_access").n,linked:this.one("SELECT count(*) n FROM ql_ticket WHERE guest_hash IS NOT NULL").n,events:this.one("SELECT count(*) n FROM ql_event").n,operations:this.one("SELECT count(*) n FROM ql_operation").n,staff:this.one("SELECT count(*) n FROM ql_staff_access").n,sessions:this.one("SELECT count(*) n FROM ql_session").n});
  return json({error:"Unsupported fixture"},400);
 }
}
export default {async fetch(req,env){const u=new URL(req.url),m=u.pathname.match(/^\/__fixture\/([0-9a-f-]{36})$/);if(m)return env.QUEUES.get(env.QUEUES.idFromName(m[1])).fetch("https://internal.invalid/fixture",{method:"POST",body:await req.text()});return worker.fetch(req,env)}};
