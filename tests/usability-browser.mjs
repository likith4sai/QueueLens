import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {openRuntime} from "./runtime.mjs";
import {qrMatrix,qrSvg} from "../web/qr.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright"),mf=openRuntime({legacy:false,assets:true,persistence:".wrangler/phase5e-browser"});let browser;
const wait=(page,text)=>page.getByText(text,{exact:true}).first().waitFor({timeout:15000});
try{
 browser=await pw.chromium.launch({...(process.env.QL_CHROME?{executablePath:process.env.QL_CHROME}:{}),headless:true,args:["--no-sandbox"]});const origin=(await mf.ready).origin,ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true}),owner=await ctx.newPage(),errors=[];
 owner.setDefaultTimeout(12000);owner.on("pageerror",e=>errors.push(e.message));await owner.goto(origin);
 await owner.keyboard.press("Tab");assert.equal(await owner.evaluate(()=>document.activeElement.textContent),"Skip to main content");await owner.keyboard.press("Enter");assert.equal(await owner.evaluate(()=>document.activeElement.id),"main-content");
 let demoRequests=0;const listen=r=>{if(r.url().includes("/api/"))demoRequests++};owner.on("request",listen);
 await owner.getByRole("button",{name:"Try interactive sample"}).click();await owner.getByRole("heading",{name:"Try a queue in action"}).waitFor();
 await owner.getByRole("button",{name:"Call next sample ticket"}).click();await wait(owner,"It's your turn! Go to Counter 1.");await owner.getByRole("button",{name:"Start sample service"}).click();await owner.getByRole("button",{name:"Complete sample service"}).click();await wait(owner,"Visit completed.");await owner.getByRole("button",{name:"Reset sample"}).click();await owner.setViewportSize({width:390,height:844});assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await owner.setViewportSize({width:1440,height:960});assert.equal(demoRequests,0);assert.equal(await owner.evaluate(()=>localStorage.length),0);
 await owner.getByRole("button",{name:"Back to setup"}).click();owner.off("request",listen);
 await owner.getByLabel("Workspace name").fill("Phase 5E Product");await owner.getByRole("button",{name:"Create workspace"}).click();await owner.getByRole("button",{name:"Done saving"}).click();await owner.getByRole("button",{name:"Share queue"}).click();
 const link=await owner.locator(".print-sign a").filter({hasText:"?join="}).getAttribute("href"),id=new URL(link).searchParams.get("join");assert.ok(id);
 const dl=owner.waitForEvent("download");await owner.getByRole("button",{name:"Download QR image"}).click();const file=await dl;const svg=readFileSync(await file.path(),"utf8");assert.equal(svg,qrSvg(link));assert.ok(svg.includes('viewBox="-4 -4 45 45"'));assert.throws(()=>qrMatrix("x".repeat(107)));
 const matrix=qrMatrix(link);const decoded=spawnSync(process.env.QL_PYTHON??"python",["tests/qr-decode.py"],{input:JSON.stringify({matrix,value:link}),encoding:"utf8"});if(decoded.status===0)console.log(decoded.stdout.trim());else throw Error(decoded.stderr||"QR decode failed");
 const mobile=await browser.newContext({viewport:{width:390,height:844}});
 await mobile.grantPermissions(["notifications"],{origin});
 // Observe real API completion without replacing the native delivery implementation.
 await mobile.addInitScript(()=>{if("ServiceWorkerRegistration" in window){const original=ServiceWorkerRegistration.prototype.showNotification;ServiceWorkerRegistration.prototype.showNotification=async function(title,options){await original.call(this,title,options);const log=JSON.parse(localStorage.getItem("ql_test_alert_log")||"[]");log.push({title,body:options.body,tag:options.tag,url:options.data?.url});localStorage.setItem("ql_test_alert_log",JSON.stringify(log))}}});
 const guest=await mobile.newPage();guest.setDefaultTimeout(12000);guest.on("pageerror",e=>errors.push(e.message));await guest.goto(link);
 const svc=guest.getByRole("button",{name:/Order pickup/});await svc.focus();await guest.keyboard.press("Space");assert.equal(await svc.getAttribute("aria-pressed"),"true");await guest.getByRole("button",{name:"Join queue",exact:true}).click();await wait(guest,"Q001");
 assert.ok(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await mobile.setOffline(true);await wait(guest,"Offline");await mobile.setOffline(false);await wait(guest,"Live");
 assert.equal(await guest.evaluate(()=>localStorage.getItem("ql_notification_pref_"+new URL(location.href).searchParams.get("join"))),null);
 assert.equal(await guest.getByRole("button",{name:"Enable browser alerts"}).getAttribute("aria-pressed"),"false");
 const granted=await guest.evaluate(()=>Notification.permission==="granted");
 await guest.getByRole("button",{name:"Enable browser alerts"}).click();
 if(granted)await guest.getByRole("button",{name:"Turn off browser alerts"}).waitFor();
 else await guest.getByText(/Notifications are blocked|Permission not granted/).waitFor();
 await guest.getByRole("button",{name:"Enable sound"}).click();await guest.getByRole("button",{name:"Turn off sound"}).waitFor();
 const otherTab=await mobile.newPage();await otherTab.goto(link);await wait(otherTab,"Q001");if(granted)await otherTab.getByRole("button",{name:"Turn off browser alerts"}).waitFor();
 await owner.getByRole("button",{name:"Staff workspace"}).click();await owner.getByRole("button",{name:"Call next"}).first().click();await guest.getByText("It's your turn!",{exact:false}).first().waitFor();await otherTab.getByText("It's your turn!",{exact:false}).first().waitFor();
 const marker="ql_turn_marker_"+id+(granted?"_system":"_sound");
 await guest.waitForFunction(k=>!!localStorage.getItem(k),marker);const firstMarker=await guest.evaluate(k=>localStorage.getItem(k),marker);
 if(granted){
  await guest.waitForFunction(()=>JSON.parse(localStorage.getItem("ql_test_alert_log")||"[]").length>=1);const log=await guest.evaluate(()=>JSON.parse(localStorage.getItem("ql_test_alert_log")));assert.equal(log.length,1);assert.ok(log[0].body.includes("Q001")&&log[0].url==="/?join="+id);
 }
 await owner.getByRole("button",{name:"Recall",exact:true}).click();await guest.waitForFunction(({k,previous})=>localStorage.getItem(k)!==previous,{k:marker,previous:firstMarker});
 if(granted){await guest.waitForFunction(()=>JSON.parse(localStorage.getItem("ql_test_alert_log")||"[]").length>=2);const log=await guest.evaluate(()=>JSON.parse(localStorage.getItem("ql_test_alert_log")));assert.equal(log.length,2);assert.equal(log[0].tag,log[1].tag);console.log("PASS native showNotification resolved exactly twice (call and recall), shared cross-tab marker; OS toast display not measured.");}
 else console.log("PASS denied permission fallback; native notification delivery not available in this browser.");
 if(granted){await guest.getByRole("button",{name:"Turn off browser alerts"}).click();await otherTab.getByRole("button",{name:"Enable browser alerts"}).waitFor();}
 await owner.getByRole("button",{name:"Start service"}).first().click();await guest.getByText("Service in progress",{exact:false}).first().waitFor();if(granted)await guest.waitForFunction(async id=>{const r=await navigator.serviceWorker.getRegistration("/");return (await r.getNotifications({tag:"ql-turn-"+id+"-1"})).length===0},id);
 await owner.getByRole("button",{name:"Complete service"}).first().click();await wait(guest,"Your ticket is completed.");await wait(guest,"Ticket ended");assert.equal(await guest.getByRole("heading",{name:"Turn alerts"}).count(),0);
 await owner.setViewportSize({width:390,height:844});assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"staff mobile document overflow");
 if(granted)assert.equal(await guest.evaluate(()=>JSON.parse(localStorage.getItem("ql_test_alert_log")).length),2);assert.deepEqual(errors,[]);console.log("PASS direct Chromium: isolated demo no API/storage, keyboard skip and service selection, download+decode QR, opt-in browser alert or denial fallback, sound activation UI, call/recall markers, serving cleanup, terminal state, mobile staff/customer widths, zero page errors.");
}finally{await browser?.close();await mf.dispose()}
