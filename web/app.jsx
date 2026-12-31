import React,{useState,useEffect,useRef} from "react";
import {createRoot} from "react-dom/client";
import {Brand,Card,Badge,Btn,Empty,QR,QrDownload,Manager,Staff,Customer,Display} from "./views.jsx";
import "./style.css";import {Analytics} from "./analytics.jsx";import {OperationsLab} from "./operations.jsx";
import {TurnAlerts} from "./turn-alerts.jsx";import {Demo} from "./demo.jsx";
const templates=[["food","Food court","Orders and collection"],["bank","Bank branch","Banking and account services"],["campus","University","Admissions and student services"],["salon","Salon","Personal care and walk-ins"],["event","Event centre","Registration and visitor support"]];
const choices=[["manager","Overview"],["lab","Operations Lab"],["analytics","Analytics"],["staff","Staff workspace"],["customer","Customer portal"],["display","Public display"]];
const params=new URLSearchParams(location.search),direct=params.has("join")?"customer":params.has("display")?"display":null;
const directId=params.get("join")||params.get("display");
const get=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const save=(k,v)=>v===null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v));
const lock=(key,fn)=>navigator.locks?navigator.locks.request(key,fn):fn();
const parseCode=code=>{const [prefix,id,secret,...rest]=code.trim().split(".");const role={QLO:"manager",QLS:"staff",QLG:"guest"}[prefix];if(!role||!id||!secret||rest.length)throw Error("Enter the full access code.");return {role,id}};
class ApiError extends Error{constructor(message,status){super(message);this.status=status}}
async function api(path,{method="GET",auth,body}={}){
 const r=await fetch("/api/"+path,{method,credentials:"same-origin",headers:{"X-QL-Session":"1",...(auth?{"X-QL-Role":auth}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 let d;try{d=await r.json()}catch{throw new ApiError("Unexpected server response",r.status)}
 if(!r.ok)throw new ApiError(d.error||"Request failed",r.status);return d;
}
const access=(id,role,body)=>api("w/"+id+"/access",{auth:role,method:"POST",body});
const session=(id,role)=>api("w/"+id+"/session",{auth:role});
const terminal=t=>["COMPLETED","CANCELLED","NO_SHOW"].includes(t?.status);
function useLive(id,mode,auth,refreshKey,onError){
 const [state,setState]=useState(null),[status,setStatus]=useState({connection:"Connecting",at:null});
 const key=[id,mode,auth].join(":");
 useEffect(()=>{
  setState(old=>old?.key===key?old:null);setStatus({connection:"Connecting",at:null});if(!id)return;
  let stopped=false,ws,timer,poll,delay=2000,reading=false,finished=false;
  const update=x=>{if(stopped||!x)return;setState(old=>old?.key===key&&old.data.revision>x.revision?old:{key,data:x});finished=mode==="customer"&&terminal(x.ticket);setStatus(old=>({...old,at:Date.now(),connection:finished?"Ticket ended":old.connection}));if(finished){clearInterval(poll);clearTimeout(timer);ws?.close()}};
  async function refresh(){if(stopped||reading||finished)return;reading=true;try{const p=mode==="customer"&&auth?"ticket":auth?"state":"public";update(await api("w/"+id+"/"+p,{auth}));if(!stopped&&!finished&&ws?.readyState!==1)setStatus(old=>({...old,connection:"Polling"}))}catch(e){if(!stopped){setStatus(old=>({...old,connection:"Offline"}));if([401,403,404].includes(e.status)){stopped=true;clearInterval(poll);clearTimeout(timer);ws?.close();setState(null);setStatus({connection:"Access ended",at:null});onError(e.message,e.status)}}}finally{reading=false}}
  function connect(){if(stopped||finished||!navigator.onLine||ws?.readyState===0||ws?.readyState===1)return;const protocol=location.protocol==="https:"?"wss:":"ws:";ws=new WebSocket(protocol+"//"+location.host+"/api/w/"+id+"/ws"+(auth?"?role="+auth:""),["queuelens"]);
   ws.onopen=()=>{if(stopped)return;setStatus(old=>({...old,connection:"Live"}));clearInterval(poll);delay=2000};
   ws.onmessage=e=>{try{update(JSON.parse(e.data));if(finished){ws.close();clearInterval(poll)}}catch{}};
   ws.onclose=()=>{if(stopped||finished)return;if(!navigator.onLine){setStatus(old=>({...old,connection:"Offline"}));return}setStatus(old=>({...old,connection:"Reconnecting"}));refresh();clearInterval(poll);poll=setInterval(()=>{if(document.visibilityState==="visible")refresh()},10000+Math.floor(Math.random()*2000));timer=setTimeout(connect,delay+Math.floor(Math.random()*1000));delay=Math.min(30000,delay*2)};
   ws.onerror=()=>ws.close();
  }
  function visible(){if(document.visibilityState==="visible")refresh()}
  function offline(){if(stopped||finished)return;clearInterval(poll);clearTimeout(timer);setStatus(old=>({...old,connection:"Offline"}));ws?.close()}
  function online(){if(stopped||finished)return;clearTimeout(timer);refresh();if(!ws||ws.readyState>=2)connect()}
  document.addEventListener("visibilitychange",visible);window.addEventListener("offline",offline);window.addEventListener("online",online);refresh();connect();return()=>{stopped=true;clearInterval(poll);clearTimeout(timer);document.removeEventListener("visibilitychange",visible);window.removeEventListener("offline",offline);window.removeEventListener("online",online);if(ws)ws.close()};
 },[key,refreshKey]);
 return {data:state?.key===key?state.data:null,...status};
}
function CodeBox({code,label,onClose}){const [copied,setCopied]=useState(false);return <Card className="access-card"><h2>{label}</h2><p className="muted">Save this private code somewhere safe. It grants access and is not part of the public queue link.</p><label>Private access code<textarea readOnly value={code} rows={3} onFocus={e=>e.target.select()}/></label><div className="row"><Btn kind="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopied(true)}catch{setCopied(false)}}}>{copied?"Copied":"Copy code"}</Btn>{onClose&&<Btn onClick={onClose}>Done saving</Btn>}</div></Card>}
function StaffAccess({id,act,busy}){const [staff,setStaff]=useState(null),[name,setName]=useState(""),[code,setCode]=useState(null),[error,setError]=useState("");
 useEffect(()=>{let live=true;api("w/"+id+"/staff",{auth:"manager"}).then(r=>{if(live)setStaff(r.staff)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[id]);
 return <Card className="access-card"><h2>Team access</h2><p className="muted">Create a one-time staff invitation, valid for 24 hours. Staff enter the code on the home page and get only counter access.</p><form className="row" onSubmit={async e=>{e.preventDefault();const r=await act({action:"invite",name});if(r){setCode(r.code);setStaff(r.staff);setName("")}}}><label className="grow">Staff member name<input value={name} required maxLength={60} onChange={e=>setName(e.target.value)} placeholder="e.g. Front desk"/></label><Btn disabled={busy||!name.trim()}>Create staff invitation</Btn></form>{code&&<CodeBox code={code} label="Staff invitation code" onClose={()=>setCode(null)}/>}
 {error&&<p role="alert" className="error">{error}</p>}{staff?.map(x=><div className="item" key={x.id}><div className="grow"><b>{x.name}</b><small>{x.status}</small></div>{!x.revoked&&<Btn kind="secondary" disabled={busy} onClick={async()=>{if(confirm("Revoke this staff member's access?")){const r=await act({action:"revoke",id:x.id});if(r)setStaff(r.staff)}}}>Revoke</Btn>}</div>)}
 </Card>
}
function App(){
 const [w,setW]=useState(()=>direct?{id:directId}:get("ql_workspace_ref"));
 const [mode,setMode]=useState(()=>direct||(w?.role==="staff"?"staff":"manager")),[ready,setReady]=useState(!w||direct==="display"),[identity,setIdentity]=useState(null);
 const [template,setTemplate]=useState("food"),[name,setName]=useState(""),[accessCode,setAccessCode]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[share,setShare]=useState(false),[team,setTeam]=useState(false),[recovery,setRecovery]=useState(null),[rotation,setRotation]=useState(null),[guestCode,setGuestCode]=useState(null),[refreshKey,setRefreshKey]=useState(0),[pending,setPending]=useState(null);
 const [releaseMode,setReleaseMode]=useState(null),[creationCode,setCreationCode]=useState("");
 useEffect(()=>{if(!w&&!params.has("demo"))api("health").then(r=>setReleaseMode(r.mode)).catch(()=>{});},[w?.id]);
 const busyRef=useRef(false);
 const id=w?.id,role=w?.role,auth=mode==="customer"?(identity?.role==="guest"? "guest":null):mode==="display"?null:role;
 const activeIdentity=mode==="customer"?identity?.actor:role?(role==="manager"?"owner":identity?.actor):null;
 const pendingKey=id&&auth&&activeIdentity?"ql_intent_"+id+"_"+auth+"_"+activeIdentity:null;
 const {data:d,connection,at}=useLive(ready&&id?id:null,mode,auth,refreshKey,(message,status)=>{if(mode==="customer"&&auth==="guest"&&[401,403].includes(status)){setIdentity(null);setGuestCode(null);setError("Ticket access ended. Recover your ticket using your saved code.")}else setError(message)});
 const svc=n=>d?.services.find(s=>s.id===n)?.name||"Service",ctr=n=>d?.counters.find(c=>c.id===n)?.name||"Counter";
 const joinUrl=id?location.origin+"/?join="+id:"",displayUrl=id?location.origin+"/?display="+id:"";
 function remember(x){save("ql_workspace_ref",{id:x.id,role:x.role});setW({id:x.id,role:x.role});setMode(x.role==="staff"?"staff":"manager");setIdentity({role:x.role,actor:x.actor});setReady(true)}
 useEffect(()=>{
  if(!id||ready)return;
  let alive=true;const verify=async()=>{
   try{
    if(direct==="customer"){try{const s=await session(id,"guest");if(alive)setIdentity(s)}catch(e){if(e.status!==401)throw e}}
    else if(!direct){const s=await session(id,role);if(alive)setIdentity(s)}
   }catch(e){if(alive){setError(e.status===401?"Your session ended. Use your saved access code.":e.message);if(!direct){save("ql_workspace_ref",null);setW(null)}}}
   finally{if(alive)setReady(true)}
  };verify();return()=>{alive=false};
 },[id,ready]);
 // Migrate legacy tab metadata only by exchanging its original owner credential.
 useEffect(()=>{
  if(direct||w)return;let old;try{old=JSON.parse(sessionStorage.getItem("ql_workspace"))}catch{}
  if(old?.manager&&old?.id){setAccessCode("QLO."+old.id+"."+old.manager);setNotice("Your previous local workspace was found. Open it using the prefilled owner code, then save a new code in Team access.")}
 },[]);
 useEffect(()=>{
  const sync=()=>setPending(pendingKey?get(pendingKey):null);sync();window.addEventListener("storage",sync);
  return()=>window.removeEventListener("storage",sync);
 },[pendingKey]);
 useEffect(()=>{if(mode==="customer"&&!direct&&id){let alive=true;session(id,"guest").then(s=>{if(alive)setIdentity(s)}).catch(()=>{});return()=>{alive=false}}else if(!direct&&role){session(id,role).then(setIdentity).catch(()=>{})}},[mode,id]);
 async function run(fn){if(busyRef.current)return false;busyRef.current=true;setBusy(true);setError("");try{return await fn()??true}catch(e){setError(e.message);return false}finally{setBusy(false);busyRef.current=false}}
 async function create(){await run(async()=>{const x=await api("workspaces",{method:"POST",body:{name,preset:template,...(creationCode?{creation_code:creationCode.trim()}:{})}});setCreationCode("");remember(x);setRecovery(x.recoveryCode);setNotice("Workspace created. Save your owner recovery code before continuing.")})}
 async function login(code=accessCode){await run(async()=>{const x=parseCode(code);if(x.role==="guest"&&direct!=="customer")throw Error("Open the original customer queue link, then use Recover ticket.");if(direct==="customer"&&(x.role!=="guest"||x.id!==id))throw Error("Use a ticket recovery code for this workspace.");const s=await access(x.id,x.role,{action:"login",role:x.role,code:code.trim()});if(x.role==="guest"){setIdentity(s);setRefreshKey(k=>k+1);setNotice("Ticket recovered.")}else{remember({...s,id:x.id});try{sessionStorage.removeItem("ql_workspace")}catch{}setNotice("Workspace opened.")}setAccessCode("")})}
 async function signOut(){await run(async()=>{await access(id,role,{action:"logout"});save("ql_workspace_ref",null);setW(null);setIdentity(null);setMode("manager");setShare(false);setTeam(false);setRecovery(null);setRotation(null);setNotice("Signed out.")})}
 async function commit(action,fields={},retry=false){return run(async()=>{
  if(!pendingKey)throw Error("Your session is not ready. Reopen the workspace.");
  return lock(pendingKey,async()=>{
   const existing=get(pendingKey),intent={action,...fields};
   if(retry&&!existing){setPending(null);setNotice("Pending action already resolved.");return true}
   if(existing&&JSON.stringify({...existing,key:undefined})!==JSON.stringify(intent)&&!retry){setPending(existing);throw Error("Resolve the pending action before starting another.")}
   const body=existing??{...intent,key:crypto.randomUUID()};save(pendingKey,body);setPending(body);
   try{const r=await api("w/"+id+"/command",{method:"POST",auth,body});save(pendingKey,null);setPending(null);setNotice(r.ticket?"Ticket Q"+String(r.ticket).padStart(3,"0")+" updated":"Updated successfully");setRefreshKey(k=>k+1);return true}
   catch(e){if(e.status>=400&&e.status<500&&e.status!==401&&e.status!==403){save(pendingKey,null);setPending(null);throw e}throw Error("Action result not confirmed. Retry the pending action safely; do not issue another ticket.")}
  });
 })}
 async function join(service_id){await run(()=>lock("ql_guest_join_"+id,async()=>{
  let s;try{s=await session(id,"guest")}catch(e){if(e.status!==401)throw e;s=await access(id,"guest",{action:"guest_start"})}
  setIdentity(s);
  try{await api("w/"+id+"/join",{method:"POST",auth:"guest",body:{service_id}});setNotice("You joined the queue. Save a recovery code to access this ticket from another device.")}
  finally{setRefreshKey(k=>k+1)}
 }))}
 async function newVisit(){await run(()=>lock("ql_guest_join_"+id,async()=>{await access(id,"guest",{action:"guest_reset"});setIdentity(null);setGuestCode(null);setRefreshKey(k=>k+1);setNotice("Choose your next service.")}))}
 async function generateGuestCode(){await run(async()=>{const r=await access(id,"guest",{action:"guest_code"});setGuestCode(r.code)})}
 async function deleteWorkspace(){if(prompt("Export any needed analytics first. Deletion removes this workspace, staff access, tickets and event history. Type DELETE to confirm.")!=="DELETE")return;await run(async()=>{await access(id,"manager",{action:"workspace_delete",confirm:"DELETE"});save("ql_workspace_ref",null);location.assign("/")})}
 async function managerAccess(body){return run(async()=>{const r=await access(id,"manager",body);if(body.action==="owner_rotate"){setRotation(null);setRefreshKey(k=>k+1);setNotice("Replacement code activated. Old owner sessions and code are revoked.")}return r})}
 async function copy(text){try{await navigator.clipboard.writeText(text);setNotice("Link copied")}catch{setNotice("Copy the link shown below.")}}
 if(!w)return <div className="landing"><a className="skip-link" href="#main-content">Skip to main content</a><header className="landing-head"><Brand/><Badge tone="green">{releaseMode==="pilot"?"Controlled pilot":"Workspace"}</Badge></header><main id="main-content" tabIndex={-1} className="start-layout"><div><p className="eyebrow">SERVICE OPERATIONS</p><h1>Less waiting.<br/><span>Better service.</span></h1><p className="lead">Manage every queue from one place. Bring customers, service teams and counter operations together in real time.</p><Card className="access-card"><h2>Open an existing workspace</h2><p className="muted">Use your saved owner recovery code or staff invitation.</p><form onSubmit={e=>{e.preventDefault();login()}}><label>Access code<textarea autoComplete="off" spellCheck={false} value={accessCode} onChange={e=>setAccessCode(e.target.value)} placeholder="QLO… or QLS…" rows={3}/></label><Btn disabled={busy||!accessCode.trim()}>Open workspace</Btn></form>{notice&&<p role="status" className="notice">{notice}</p>}</Card><Btn kind="secondary" onClick={()=>location.assign("/?demo=1")}>Try interactive sample</Btn><p className="muted demo-hint">Explore the customer and staff journey without creating a workspace.</p></div><Card className="create"><h2>Set up your workspace</h2><p className="muted">Start with a service template. Customize it later.</p><label>Workspace name<input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Riverside Service Centre" maxLength={60}/></label>{releaseMode==="pilot"&&<label>Pilot creation code<input type="password" autoComplete="off" value={creationCode} onChange={e=>setCreationCode(e.target.value)} required/><small>Contact the operator for a creation code. Existing queues remain accessible by link.</small></label>}<fieldset className="template-group"><legend>Business type</legend><div className="templates">{templates.map(([v,title,sub])=><button key={v} className={"template "+(template===v?"selected":"")} aria-pressed={template===v} onClick={()=>setTemplate(v)}><strong>{title}</strong><small>{sub}</small></button>)}</div></fieldset>{error&&<p role="alert" className="error">{error}</p>}<Btn onClick={create} disabled={busy||(releaseMode==="pilot"&&!creationCode.trim())}>{busy?"Connecting…":"Create workspace"}</Btn></Card></main></div>;
 if(!ready)return <div className="landing"><Brand/><Card><Empty>Checking your saved session…</Empty></Card></div>;
 const title={manager:"Operations overview",analytics:"Operational analytics",lab:"Operations lab",staff:"Counter workspace",customer:"Your queue",display:"Now serving"}[mode];
 const nav=role==="staff"?choices.filter(([m])=>m==="staff"||m==="display"):choices;
 return <div className={"shell "+(direct?"direct":"")}><a className="skip-link" href="#main-content">Skip to main content</a>{!direct&&<aside className="sidebar"><Brand/><div className="workspace-name"><span className="workspace-icon">{(d?.name||"Q")[0]}</span><div><b>{d?.name||"Workspace"}</b><small>{role==="staff"?"Staff access":"Owner access"}</small></div></div><nav aria-label="Workspace views">{nav.map(([m,label])=><button key={m} aria-current={mode===m?"page":undefined} className={mode===m?"active":""} onClick={()=>{setMode(m);setError("");setNotice("");setTeam(false)}}>{label}</button>)}</nav><div className="sidebar-foot">Local MVP<small>QueueLens / Phase 5E</small></div></aside>}
 <div className="main"><header className="topbar">{direct?<Brand/>:<small className="muted">Workspace / {mode.charAt(0).toUpperCase()+mode.slice(1)}</small>}<div className="row"><span role="status" aria-label="Connection status"><Badge tone={connection==="Live"?"green":"amber"}>{connection}</Badge></span>{!direct&&<><Btn kind="secondary" onClick={()=>setShare(!share)}>Share queue</Btn>{role==="manager"&&<Btn kind="secondary" onClick={()=>setTeam(!team)}>Team access</Btn>}<Btn kind="secondary" disabled={busy} onClick={signOut}>Sign out</Btn></>}</div></header>
 <main id="main-content" tabIndex={-1} className="content"><div className="heading"><div><p className="eyebrow">{d?.name||"QueueLens"}</p><h1>{title}</h1><p className="muted">{mode==="manager"?"Monitor customer flow and manage your service operation.":mode==="lab"?"Detect capacity pressure and compare simulated staffing strategies.":mode==="analytics"?"Measure historical service performance and export validated data.":mode==="staff"?"Call, serve and complete tickets from one place.":mode==="customer"?"Check in and follow your place in line.":"Proceed to the indicated counter when called."}</p></div>{d&&<Badge tone={d.accepting?"green":"amber"}>{d.accepting?"Intake open":"Intake paused"}</Badge>}</div>
 {error&&<div className="error" role="alert">{error}<button aria-label="Dismiss error" onClick={()=>setError("")}>Dismiss</button></div>}{notice&&<div className="notice" role="status">{notice}<button aria-label="Dismiss notice" onClick={()=>setNotice("")}>Dismiss</button></div>}
 {at&&["Offline","Reconnecting","Polling"].includes(connection)&&<p className="muted" role="status">Last updated {new Date(at).toLocaleTimeString()} · {connection==="Polling"?"Checking periodically":"Updates may be delayed."}</p>}
 {recovery&&<CodeBox code={recovery} label="Owner recovery code" onClose={()=>setRecovery(null)}/>}
 {team&&!direct&&role==="manager"&&<><StaffAccess id={id} act={managerAccess} busy={busy}/><Card><h2>Owner recovery</h2><p className="muted">Prepare and save a new owner code before activating it. This prevents losing access if the activation response is interrupted. All other owner sessions and the old code will stop working.</p>{rotation?<><CodeBox code={rotation} label="Replacement owner code — not active yet"/><div className="row"><Btn disabled={busy} onClick={()=>{if(confirm("Confirm you have saved this replacement code outside QueueLens."))managerAccess({action:"owner_rotate",code:rotation})}}>Activate saved code</Btn><Btn kind="secondary" disabled={busy} onClick={()=>setRotation(null)}>Discard replacement</Btn></div></>:<Btn kind="secondary" disabled={busy} onClick={()=>setRotation("QLO."+id+"."+crypto.randomUUID()+crypto.randomUUID())}>Prepare replacement code</Btn>}</Card><Card><h2>Workspace data and privacy</h2><p>Only anonymous ticket numbers and service operations are needed. Avoid personal information in labels. Ticket recovery and expired access data are cleaned on use; operational history remains until you export and delete the workspace. Pilot history is bounded; export before the limit.</p><Btn kind="secondary" disabled={busy} onClick={deleteWorkspace}>Delete workspace</Btn></Card></>}
 {share&&!direct&&<Card className="share print-sign"><QR link={joinUrl}/><div><h2>{d?.name||"QueueLens"} — Join the queue</h2><p className="muted">Scan from a reachable device. Localhost works on this computer only.</p><a href={joinUrl} target="_blank" rel="noreferrer">{joinUrl}</a><div className="row no-print"><Btn kind="secondary" onClick={()=>copy(joinUrl)}>Copy link</Btn><Btn kind="secondary" onClick={()=>window.print()}>Print QR sign</Btn><QrDownload link={joinUrl}/><a className="btn secondary" href={displayUrl} target="_blank" rel="noreferrer">Open display</a></div></div></Card>}
 {mode==="manager"&&d&&d.counts&&d.counts.WAITING===undefined&&d.recent.length===0&&<Card><h2>Start serving customers</h2><p className="muted">1. Configure your services and counters. 2. Invite staff. 3. Print the public QR sign and test a customer visit.</p><div className="row"><Btn kind="secondary" onClick={()=>setTeam(true)}>Invite staff</Btn><Btn kind="secondary" onClick={()=>setShare(true)}>Get queue sign</Btn><Btn kind="secondary" onClick={()=>setMode("staff")}>Open counter workspace</Btn></div></Card>}{pending&&<Card className="access-card"><h2>Pending action</h2><p>The last {pending.action.replace("_"," ")} may already have succeeded. Resolve it before another change.</p><Btn disabled={busy} onClick={()=>commit(pending.action,{},true)}>Retry pending action</Btn></Card>}
 {mode==="analytics"?<Analytics id={id} auth={role} api={api}/>:!d?<Card><Empty>{connection==="Access ended"?"Workspace or session unavailable. Check the link or return to setup.":connection==="Offline"?"Connection unavailable. Reconnect to load the current queue.":"Connecting to your workspace."}</Empty></Card>:mode==="lab"&&d.counts?<OperationsLab d={d} id={id} auth={role} api={api}/>:mode==="manager"&&d.counts?<Manager d={d} svc={svc} busy={busy||!!pending} commit={commit}/>:mode==="staff"&&d.counts?<Staff d={d} svc={svc} busy={busy||!!pending} commit={commit}/>:mode==="customer"?<><Customer d={d} svc={svc} ctr={ctr} busy={busy||!!pending} commit={commit} join={join} newVisit={newVisit}/><div className="customer-wrap">{d.ticket?<><TurnAlerts key={id+":"+d.ticket.number} id={id} ticket={d.ticket} counter={ctr(d.ticket.counter_id)} connection={connection}/>{guestCode?<CodeBox code={guestCode} label="Ticket recovery code" onClose={()=>setGuestCode(null)}/>:<Card className="access-card"><h2>Keep your ticket</h2><p className="muted">Your ticket opens automatically in this browser. Save a private code for another device. Generating a new code invalidates the previous one. Keep this page open for turn updates.</p><Btn kind="secondary" disabled={busy} onClick={generateGuestCode}>Get ticket recovery code</Btn></Card>}</>:<Card className="access-card"><h2>Already have a ticket?</h2><form onSubmit={e=>{e.preventDefault();login()}}><label>Ticket recovery code<textarea autoComplete="off" spellCheck={false} rows={3} value={accessCode} onChange={e=>setAccessCode(e.target.value)} placeholder="QLG…"/></label><Btn kind="secondary" disabled={busy||!accessCode.trim()}>Recover ticket</Btn></form></Card>}</div></>:mode==="display"&&d.active?<Display d={d} svc={svc} ctr={ctr} joinUrl={joinUrl}/>:<Card><Empty>Loading view.</Empty></Card>}
 {d?.admissions_paused&&<p role="status" className="notice">History limit approaching. New admissions are paused; finish existing visits and export history. Contact the operator.</p>}</main><footer>QueueLens - Estimated waits are approximate</footer></div></div>
}
createRoot(document.getElementById("root")).render(params.get("demo")==="1"?<Demo onExit={()=>location.assign("/")}/>:<App/>);
