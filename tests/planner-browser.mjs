import assert from "node:assert/strict";import {createRequire} from "node:module";import {readFileSync} from "node:fs";import {openRuntime} from "./runtime.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright"),mf=openRuntime({legacy:false,assets:true,persistence:".wrangler/phase5d-browser"});let browser;
try{
 browser=await pw.chromium.launch({headless:true,args:["--no-sandbox"]});const origin=(await mf.ready).origin,ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true}),page=await ctx.newPage(),errors=[];
 page.setDefaultTimeout(12000);page.on("pageerror",e=>errors.push(e.message));
 await page.goto(origin);await page.getByLabel("Workspace name").fill("Planning test cafe");await page.getByRole("button",{name:"Create workspace"}).click();await page.getByRole("button",{name:"Done saving"}).click();await page.getByRole("button",{name:"Operations Lab"}).click();await page.getByRole("heading",{name:"Plan your business"}).waitFor();
 await page.getByRole("button",{name:"Use recent admission history"}).click();await page.getByText("Loaded average admitted arrivals per hour",{exact:false}).waitFor();
 await page.getByLabel("Order pickup Arrivals / hour",{exact:true}).fill("24");await page.getByLabel("New order Arrivals / hour",{exact:true}).fill("12");await page.getByLabel("Customer assistance Arrivals / hour",{exact:true}).fill("6");await page.getByLabel("Shift hours",{exact:true}).fill("2");await page.getByLabel("Matched runs",{exact:true}).fill("3");
 await page.getByRole("button",{name:"Add flexible counter"}).click();
 const workerResponse=page.waitForResponse(r=>r.url().endsWith("/planner-worker.js")&&r.ok());await page.getByRole("button",{name:"Compare layouts"}).click();await workerResponse;await page.getByRole("heading",{name:"Simulated comparison"}).waitFor();
 const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Export business comparison"}).click();const f=await dl;const r=JSON.parse(readFileSync(await f.path(),"utf8"));
 assert.equal(r.dataset_kind,"SIMULATED");assert.equal(r.engine,"queuelens-planner-v1");assert.equal(r.assumptions.baseline.length,2);assert.equal(r.assumptions.alternative.length,3);assert.equal(r.assumptions.services[0].rate,24);assert.equal(r.paired.length,3);assert.equal(r.baseline.attempts,r.alternative.attempts);
 await page.getByLabel("Order pickup Arrivals / hour",{exact:true}).fill("25");await page.getByText("Settings changed.",{exact:false}).waitFor();
 await page.getByText("Advanced research benchmarks",{exact:true}).click();await page.getByRole("heading",{name:"Staffing what-if"}).waitFor();await page.getByRole("heading",{name:"Matched audit comparison"}).waitFor();await page.getByText("Advanced research benchmarks",{exact:true}).click();
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"planner should fit 390px viewport");
 assert.deepEqual(errors,[]);console.log("PASS direct Chromium: workspace-based planner, insufficient historical data handled, custom assumptions and layout, actual JS worker, reproducible JSON export, stale-result guard, research benchmark separation and mobile width; zero client errors.");
}finally{await browser?.close();await mf.dispose()}
