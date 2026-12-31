/** Phase 5A diagnostic. Known product gaps are deliberately recorded, not treated as passing release gates.
 * All operations occur in temporary locally-created workspaces; no credentials enter the report.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {openRuntime} from "./runtime.mjs";
import {fetchSnapshot,analyze} from "../src/analytics.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright");
const mf=openRuntime(), results=[],base="http://localhost/api/", testOrigin="https://queuelens.test";
let browser,loseIssue=false;
function record(id,status,evidence){results.push({id,status,evidence});console.log(status,id,evidence)}
const tok=()=>crypto.randomUUID()+crypto.randomUUID();
async function request(path,{auth,body,headers={}}={}){
 const r=await mf.dispatchFetch(base+path,{method:body===undefined?"GET":"POST",headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body===undefined?{}:{"Content-Type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const txt=await r.text();let data;try{data=JSON.parse(txt)}catch{data=null}return {status:r.status,data,contentType:r.headers.get("Content-Type")};
}
async function ctx(viewport={width:1440,height:900}){
 const c=await browser.newContext({viewport,acceptDownloads:true});
 await c.route(testOrigin+"/**",async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.pathname.startsWith("/api/")){
   const r=await mf.dispatchFetch("http://localhost"+u.pathname+u.search,{method:req.method(),headers:req.headers(),...(req.postData()?{body:req.postData()}:{})});
   if(loseIssue&&u.pathname.endsWith("/command")&&JSON.parse(req.postData()||"{}").action==="issue"){loseIssue=false;await r.arrayBuffer();return route.abort("failed")}
   await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
  }else{
   const file={"/":"index.html","/app.js":"app.js","/app.css":"app.css"}[u.pathname];
   if(!file)return route.fulfill({status:404,body:"not found"});
   await route.fulfill({status:200,contentType:file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":"text/html",body:readFileSync(resolve("public",file))});
  }
 });await c.routeWebSocket("wss://queuelens.test/**",s=>s.close());return c;
}
const waitText=(page,t)=>page.getByText(t,{exact:true}).first().waitFor({timeout:15000});
try{
 browser=await pw.chromium.launch({headless:true,args:["--no-sandbox"]});
 // One bounded direct browser probe of Miniflare's actual listening endpoint (not a Wrangler site deploy).
 const direct=await browser.newContext();const testPage=await direct.newPage();
 try{const u=await mf.ready;const r=await testPage.goto(new URL("/api/health",u).href,{timeout:5000});assert.equal(r.status(),200);assert.ok((await r.json()).ok);record("direct-health","PASS","Chromium reached actual Miniflare HTTP health endpoint; full Wrangler/asset connectivity still not tested.")}
 catch(e){record("direct-health","BLOCKED","Direct Miniflare health endpoint could not be reached by browser within bounded probe.")}
 await direct.close();
 const c=await ctx(),page=await c.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(testOrigin);await page.getByLabel("Workspace name").fill("Phase 5A Local Audit");await page.getByRole("button",{name:/Create workspace/}).click();await page.getByRole("heading",{name:"Operations overview"}).waitFor();await page.getByRole("heading",{name:"Service queues"}).waitFor();
 const w=await page.evaluate(()=>JSON.parse(sessionStorage.getItem("ql_workspace")));assert.ok(w?.manager&&w?.staff);
 record("onboarding-basic","PASS","Workspace created through template UI; manager session persisted within the current tab.");
 const resetOwner=await c.newPage();await resetOwner.goto(testOrigin);await resetOwner.getByRole("button",{name:/Create workspace/}).waitFor();assert.equal(await resetOwner.getByRole("button",{name:/sign in|recover workspace|open workspace/i}).count(),0);await resetOwner.close();
 record("owner-recovery","GAP","Fresh tab in same browser context opens create-workspace screen; no login/recovery UI. Manager and staff long-lived credentials co-reside in sessionStorage.");
 await page.getByRole("button",{name:/Share queue/}).click();const link=await page.locator("a").filter({hasText:"?join="}).getAttribute("href");const displayLink=await page.getByRole("link",{name:"Open display"}).getAttribute("href");assert.ok(link&&displayLink);await page.getByRole("img",{name:"Join queue QR code"}).waitFor();
 record("public-share","PASS","Permanent workspace ID join URL, separate public display URL, QR visible without manager token in shared URLs.");
 const mobile=await ctx({width:390,height:844}),guest=await mobile.newPage();await guest.goto(link);await guest.getByRole("button",{name:/Order pickup/}).click();await guest.getByRole("button",{name:"Join queue"}).click();await waitText(guest,"Your ticket");await waitText(guest,"Q001");await guest.reload();await waitText(guest,"Q001");
 const newTab=await mobile.newPage();await newTab.goto(link);await newTab.getByRole("heading",{name:"Choose your service"}).waitFor();assert.equal(await newTab.getByText("Q001",{exact:true}).count(),0);await newTab.close();
 record("guest-join-reload","PASS","Mobile anonymous external join, ticket number and same-tab reload recovery.");record("guest-recovery","GAP","New tab with the same join URL has no ticket recovery; original ticket remains on the queue. No persistent cross-tab ticket or recovery code.");
 assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 const publicCtx=await ctx(),display=await publicCtx.newPage();await display.goto(displayLink);await waitText(display,"No tickets currently being called.");
 await page.getByRole("button",{name:"Staff workspace"}).click();await page.getByRole("heading",{name:"Waiting queue"}).waitFor();await page.getByRole("button",{name:"Call next"}).first().click();await guest.getByText("It's your turn!",{exact:false}).first().waitFor();await waitText(display,"Q001");
 await page.getByRole("button",{name:"Start service"}).first().click();await guest.getByText("Service in progress",{exact:false}).first().waitFor();await page.getByRole("button",{name:"Complete service"}).first().click();await waitText(guest,"Your ticket is completed.");
 record("customer-staff-display","PASS","Independent browser contexts: join, called, start, complete and public display updated through polling fallback. No WebSocket browser delivery claim.");
 // Simulate an ordinary lost response after server commits a walk-in issue.
 const p="w/"+w.id+"/";let prior=(await request(p+"state",{auth:w.manager})).data;
 await page.getByLabel("Walk-in service").selectOption("2");loseIssue=true;await page.getByRole("button",{name:"Issue ticket"}).click();await page.getByRole("alert").first().waitFor();await page.getByRole("button",{name:"Issue ticket"}).click();
 await page.getByRole("status").first().waitFor();
 let latest=(await request(p+"state",{auth:w.manager})).data;assert.equal((latest.counts.WAITING??0)-(prior.counts.WAITING??0),2);
 record("ambiguous-command-retry","GAP","Lost successful walk-in response followed by Staff Issue retry produced two WAITING tickets; UI generates new command key each attempt.");
 await page.getByRole("button",{name:"Analytics"}).click();await page.getByRole("heading",{name:"Prediction lab"}).waitFor({timeout:15000});await page.getByText("Research gate passed",{exact:true}).waitFor();await page.getByRole("heading",{name:"Data pipeline and export"}).waitFor();
 const dl=page.waitForEvent("download");await page.getByRole("button",{name:"ETA features CSV"}).click();const f=await dl;const csv=readFileSync(await f.path(),"utf8");assert.ok(csv.includes("wait_seconds"));assert.equal(csv.trim().split(/\r?\n/).length,2);
 record("analytics-prediction-export","PASS","Recorded real local event history, rendered prediction evidence, and exported one labeled ETA row.");
 await page.getByRole("button",{name:"Operations Lab"}).click();await page.getByRole("heading",{name:"Staffing what-if"}).waitFor();await page.getByLabel("Business scenario").selectOption("bank");await page.getByLabel("Demand pattern").selectOption("surge");await page.getByLabel("Staffing budget").selectOption("extra_allowed");await page.getByRole("heading",{name:"Add one flexible counter",exact:true}).waitFor();
 record("operations-lab","PASS","Scenario controls and evidence-gated recommendation rendered; precomputed benchmark, not custom live simulation.");
 assert.deepEqual(errors,[]);record("browser-errors-width","PASS","No manager page JavaScript errors; mobile guest page fit viewport.");
 // Isolated workspace for edge-case probes.
 const w2=(await request("workspaces",{body:{preset:"bank",name:"Local edge audit"}})).data,p2="w/"+w2.id+"/";
 const cmd=(action,fields={},auth=w2.manager,key=crypto.randomUUID())=>request(p2+"command",{auth,body:{action,...fields,key}});
 const state=()=>request(p2+"state",{auth:w2.manager});
 assert.equal((await request(p2+"state",{auth:w.manager})).status,403);assert.equal((await request(p2+"events",{auth:w2.staff})).status,403);
 assert.equal((await cmd("intake",{accepting:false},w2.staff)).status,403);record("role-workspace-isolation","PASS","Other workspace manager and staff event/config requests denied.");
 await cmd("counter_open",{id:1,enabled:false});await cmd("counter_open",{id:2,enabled:false});
 const g=tok(),j=await request(p2+"join",{auth:g,body:{service_id:1}});assert.equal(j.status,201);assert.equal(j.data.eta,null);assert.equal(j.data.ahead,0);
 record("join-no-capacity","GAP","Join accepted while every compatible counter closed; ETA null, position zero. Current customer UI still displays approaching-turn notice.");
 const rj=await request(p2+"join",{auth:g,body:{service_id:1}});assert.equal(rj.status,200);assert.equal(rj.data.ticket.number,j.data.ticket.number);record("guest-retry","PASS","Identical credential replay returns original guest ticket.");
 const noAuth=await request(p2+"state");assert.equal(noAuth.status,403);
 const pub=(await request(p2+"public")).data;assert.equal(pub.active.length,0);assert.ok(!JSON.stringify(pub).includes(w2.manager));record("public-scope","PASS","Public endpoint did not reveal waiting-ticket identities or manager credential.");
 const g2=tok();const j2=await request(p2+"join",{auth:g2,body:{service_id:1}});assert.equal(j2.status,201);
 assert.equal((await cmd("cancel",{ticket:j2.data.ticket.number},g)).status,403);
 await cmd("counter_open",{id:1,enabled:true});const keys=[crypto.randomUUID(),crypto.randomUUID()];
 const race=await Promise.all(keys.map(k=>cmd("call",{counter_id:1},w2.staff,k)));assert.equal(race.filter(x=>x.status===200).length,1);assert.equal(race.find(x=>x.status===200).data.ticket,j.data.ticket.number);
 const replay=await cmd("call",{counter_id:1},w2.staff,keys[race.findIndex(x=>x.status===200)]);assert.equal(replay.status,200);assert.ok(replay.data.replayed);
 record("transaction-idempotence","PASS","Concurrent call disallowed duplicate assignment; same command key returns original result; foreign guest cancellation denied.");
 const rr=await mf.dispatchFetch(base+p2+"ws",{headers:{Upgrade:"websocket","Sec-WebSocket-Protocol":"queuelens, ql-auth."+g,Origin:"https://untrusted.example"}});
 assert.equal(rr.status,101);rr.webSocket.accept();rr.webSocket.close();
 record("ws-origin","GAP","Authenticated local WebSocket accepted an explicitly unrelated Origin; no origin policy enforced. Credential is still required for private scope.");
 // Probe bounded malformed user inputs; don't stress or flood.
 const malformed=await request("workspaces",{body:{preset:"constructor"}});
 record("validation-prototype-key",malformed.status>=500?"GAP":"OBSERVED", "Invalid inherited preset name returned HTTP "+malformed.status+" (expected controlled 400).");
 assert.ok([400,403].includes((await cmd("recall",{ticket:j.data.ticket.number},w2.staff)).status));
 assert.ok([400,403].includes((await cmd("transfer",{ticket:j2.data.ticket.number,service_id:2},w2.staff)).status));
 record("staff-exceptions","GAP","Recall and transfer actions unavailable. No-show terminal; service settings lack disable/archive and operating hours.");
 const hist=await fetchSnapshot(async(after,until)=>(await request(p2+"events?after="+after+(until===null?"":"&until="+until),{auth:w2.manager})).data);
 assert.ok(analyze(hist).summary.arrivals>=2);record("event-replay","PASS","Revision-pinned event export reconstructed local history after edge-case operations.");
 await c.close();await mobile.close();await publicCtx.close();
}finally{
 if(browser)await browser.close();await mf.dispose();
 mkdirSync(".wrangler/audit",{recursive:true});
 writeFileSync(".wrangler/audit/product-audit-results.json",JSON.stringify({transport:"Browser UI intercepted HTTPS routed to actual local Worker; WebSocket fallback forced",results},null,2)+"\n");
}

