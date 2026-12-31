import assert from "node:assert/strict";import {createRequire} from "node:module";import {readFileSync,mkdirSync,writeFileSync} from "node:fs";import {resolve} from "node:path";import {openRuntime} from "./runtime.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright"),mf=openRuntime({assets:true});
let browser;
function writeFixture(snap){mkdirSync(".wrangler",{recursive:true});writeFileSync(".wrangler/analytics-qa-snapshot.json",JSON.stringify(snap,null,2))}
try{
 const base="http://localhost/api/";
 async function post(path,body,auth){const r=await mf.dispatchFetch(base+path,{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+auth}:{})},body:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json()}
 const w=await post("workspaces",{preset:"campus",name:"University Service Centre"});
 const command=(action,fields={})=>post("w/"+w.id+"/command",{action,...fields,key:crypto.randomUUID()},w.staff);
 for(let i=0;i<3;i++){const t=await command("issue",{service_id:i%2+1});await command("call",{counter_id:1});if(i===2)await command("no_show",{ticket:t.ticket});else{await command("start",{ticket:t.ticket});await command("complete",{ticket:t.ticket})}}
 await command("issue",{service_id:1});
 browser=await pw.chromium.launch({headless:true,args:["--no-sandbox"]});
 const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto((await mf.ready).origin);await page.getByLabel("Access code",{exact:true}).fill("QLO."+w.id+"."+w.manager);await page.getByRole("button",{name:"Open workspace"}).click();await page.getByRole("heading",{name:"Service queues"}).waitFor();await page.getByRole("button",{name:/Analytics/}).click();
 await page.getByRole("heading",{name:"Operational analytics"}).waitFor();await page.getByRole("heading",{name:"Data pipeline and export"}).waitFor({timeout:15000});
 await page.getByRole("heading",{name:"Prediction lab"}).waitFor();await page.getByText("Research gate passed",{exact:true}).waitFor();await page.getByText("Baseline preferred",{exact:true}).waitFor();await page.getByRole("heading",{name:"Initial wait estimates"}).waitFor();assert.ok(await page.getByRole("cell",{name:"#4",exact:true}).count());
 assert.equal(await page.locator(".metrics .metric").first().textContent(),"4");assert.equal(await page.locator(".metrics .metric").nth(2).textContent(),"2");
 await page.getByLabel("Window").selectOption("1");await page.getByText("Hourly arrivals and completions (UTC)").waitFor();
 const dl=page.waitForEvent("download");await page.getByRole("button",{name:"ETA features CSV"}).click();const f=await dl;const path=await f.path();const contents=readFileSync(path,"utf8");assert.ok(contents.startsWith("dataset_kind,workspace_id,ticket_number,join_revision"));assert.equal(contents.trim().split(/\r?\n/).length,3);
 const jl=page.waitForEvent("download");await page.getByRole("button",{name:"Replay JSON (all)"}).click();const j=await jl;const snap=JSON.parse(readFileSync(await j.path(),"utf8"));assert.equal(snap.dataset_kind,"LOCAL_DEMO");assert.equal(snap.events.length,snap.until);assert.equal(snap.workspace_id,w.id);writeFixture(snap);
 mkdirSync(".wrangler/screens",{recursive:true});await page.screenshot({path:".wrangler/screens/analytics.png",fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:".wrangler/screens/analytics-mobile.png",fullPage:true});
 assert.deepEqual(errors,[]);console.log("PASS: Chromium analytics dashboard, window filter, ETA CSV (2 label rows), replay JSON, prediction lab and desktop/mobile layout. Browser transport: direct local Miniflare site.");
}finally{if(browser)await browser.close();await mf.dispose()}


