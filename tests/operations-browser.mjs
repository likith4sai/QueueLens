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
 await page.goto((await mf.ready).origin);await page.getByLabel("Access code",{exact:true}).fill("QLO."+w.id+"."+w.manager);await page.getByRole("button",{name:"Open workspace"}).click();await page.getByRole("heading",{name:"Service queues"}).waitFor();await page.getByRole("button",{name:"Operations Lab"}).click();
 await page.getByText("Advanced research benchmarks",{exact:true}).click();await page.getByRole("heading",{name:"Staffing what-if"}).waitFor({timeout:15000});
 await page.getByText("Idle eligible capacity",{exact:true}).waitFor();
 await page.getByLabel("Business scenario").selectOption("bank");
 await page.getByLabel("Demand pattern").selectOption("surge");
 await page.getByLabel("Staffing budget").selectOption("extra_allowed");
 await page.getByRole("heading",{name:"Add one flexible counter",exact:true}).waitFor();
 await page.getByText("Research gate passed",{exact:true}).waitFor();
 await page.getByLabel("Counter layout").selectOption("cross_both");
 const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Export scenario comparison"}).click();
 const f=await dl;const e=JSON.parse(readFileSync(await f.path(),"utf8"));assert.equal(e.dataset_kind,"SIMULATED");assert.equal(e.selected,"cross_both");assert.equal(e.domain,"bank");assert.equal(e.alternative.joins,e.baseline.joins);
 mkdirSync(".wrangler/screens",{recursive:true});await page.screenshot({path:".wrangler/screens/operations.png",fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:".wrangler/screens/operations-mobile.png",fullPage:true});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));assert.deepEqual(errors,[]);
 console.log("PASS: Operations Lab through real Worker, live bottleneck, scenario/budget/alternative selection, JSON export, desktop/mobile layout.");
}finally{if(browser)await browser.close();await mf.dispose()}


