import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {openRuntime} from "./runtime.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright");
let mf,browser,origin,transport="direct",dropIssue=false;
const wait=async(page,text)=>page.getByText(text,{exact:true}).first().waitFor({timeout:15000});
async function ctx(viewport={width:1440,height:900}){
 const c=await browser.newContext({viewport});
 if(transport==="intercept"){
  await c.route(origin+"/**",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.pathname.startsWith("/api/")){
    const r=await mf.dispatchFetch(req.url(),{method:req.method(),headers:await req.allHeaders(),...(req.postData()?{body:req.postData()}:{})});
    if(dropIssue&&u.pathname.endsWith("/command")&&JSON.parse(req.postData()||"{}").action==="issue"){dropIssue=false;await r.arrayBuffer();return route.abort("failed")}
    await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
   }else{
    const file={"/":"index.html","/app.js":"app.js","/app.css":"app.css"}[u.pathname];if(!file)return route.fulfill({status:404,body:"Not found"});
    await route.fulfill({status:200,contentType:file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":"text/html",body:readFileSync(resolve("public",file))});
   }
  });
  await c.routeWebSocket("wss://queuelens.test/**",s=>s.close());
 }else{
  await c.route("**/api/w/*/command",async route=>{
   if(dropIssue&&JSON.parse(route.request().postData()||"{}").action==="issue"){dropIssue=false;const r=await route.fetch();assert.equal(r.status(),200);return route.abort("failed")}
   return route.continue();
  });
 }
 return c;
}
try{
 browser=await pw.chromium.launch({headless:true,args:["--no-sandbox"]});
 let ownerContext,owner;
 try{
  mf=openRuntime({legacy:false,persistence:".wrangler/phase5b-browser",assets:true});
  origin=(await mf.ready).origin;
  ownerContext=await ctx();owner=await ownerContext.newPage();
  await owner.goto(origin,{timeout:8000});await owner.getByRole("button",{name:"Create workspace"}).waitFor({timeout:5000});
  console.log("DIRECT actual Miniflare site reached:",origin);
 }catch(e){
  console.log("DIRECT site blocked:",e.message.split("\n")[0]);await ownerContext?.close();if(mf)await mf.dispose();transport="intercept";origin="https://queuelens.test";mf=openRuntime({legacy:false,persistence:".wrangler/phase5b-browser-fallback"});ownerContext=await ctx();owner=await ownerContext.newPage();await owner.goto(origin);
 }
 const errors=[];owner.on("pageerror",e=>{errors.push(e.message);console.log("browser error",e.message)});owner.on("response",async r=>{if(r.url().includes("/api/")&&r.status()>=400){let d;try{d=await r.json()}catch{};console.log("API error",new URL(r.url()).pathname,r.status(),d?.error)}});owner.setDefaultTimeout(8000);
 await owner.getByLabel("Workspace name").fill("Phase 5B Product");await owner.getByRole("button",{name:"Create workspace"}).click();await owner.getByRole("heading",{name:"Owner recovery code"}).waitFor().catch(async e=>{console.log("Creation alert:",await owner.getByRole("alert").allTextContents());throw e});
 const ownerCode=await owner.getByLabel("Private access code").inputValue();assert.ok(ownerCode.startsWith("QLO."));
 await owner.getByRole("button",{name:"Done saving"}).click();await owner.getByRole("heading",{name:"Service queues"}).waitFor();
 const saved=await owner.evaluate(()=>JSON.parse(localStorage.getItem("ql_workspace_ref")));assert.equal(saved.role,"manager");assert.deepEqual(Object.keys(saved).sort(),["id","role"]);
 const cookie=(await ownerContext.cookies()).find(c=>c.name==="ql_manager");assert.ok(cookie?.httpOnly&&cookie.sameSite==="Strict");assert.equal(await owner.evaluate(()=>document.cookie.includes("ql_manager")),false);
 const fresh=await ownerContext.newPage();await fresh.goto(origin);await fresh.getByRole("heading",{name:"Service queues"}).waitFor();await fresh.close();
 const another=await ctx(),recoverOwner=await another.newPage();await recoverOwner.goto(origin);await recoverOwner.getByLabel("Access code",{exact:true}).fill(ownerCode);await recoverOwner.getByRole("button",{name:"Open workspace"}).click();await recoverOwner.getByRole("heading",{name:"Service queues"}).waitFor();await another.close();
 await owner.getByRole("button",{name:"Team access"}).click();await owner.getByRole("button",{name:"Prepare replacement code"}).click();const replacement=await owner.getByLabel("Private access code").inputValue();assert.ok(replacement.startsWith("QLO."));owner.once("dialog",d=>d.accept());await owner.getByRole("button",{name:"Activate saved code"}).click();await owner.getByText("Replacement code activated.",{exact:false}).first().waitFor();await owner.getByLabel("Staff member name").fill("Counter agent");await owner.getByRole("button",{name:"Create staff invitation"}).click();
 const staffCode=await owner.getByLabel("Private access code").inputValue();assert.ok(staffCode.startsWith("QLS."));
 const employee=await ctx(),staff=await employee.newPage();await staff.goto(origin);await staff.getByLabel("Access code",{exact:true}).fill(staffCode);await staff.getByRole("button",{name:"Open workspace"}).click();await staff.getByRole("heading",{name:"Waiting queue"}).waitFor();assert.equal(await staff.getByRole("button",{name:"Analytics",exact:true}).count(),0);
 await owner.getByRole("button",{name:"Team access"}).click();await owner.getByRole("button",{name:"Share queue"}).click();
 const link=await owner.locator("a").filter({hasText:"?join="}).getAttribute("href");
 const mobile=await ctx({width:390,height:844}),customer=await mobile.newPage();customer.on("pageerror",e=>errors.push(e.message));
 await customer.goto(link);await customer.getByRole("button",{name:/Order pickup/}).click();await customer.getByRole("button",{name:"Join queue"}).click();await wait(customer,"Q001");
 await customer.getByRole("button",{name:"Get ticket recovery code"}).click();const ticketCode=await customer.getByLabel("Private access code").inputValue();assert.ok(ticketCode.startsWith("QLG."));
 const tab=await mobile.newPage();await tab.goto(link);await wait(tab,"Q001");await tab.close();
 const phone=await ctx({width:390,height:844}),other=await phone.newPage();await other.goto(link);await other.getByLabel("Ticket recovery code").fill(ticketCode);await other.getByRole("button",{name:"Recover ticket"}).click();await wait(other,"Q001");
 assert.ok(await customer.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));mkdirSync(".wrangler/screens",{recursive:true});await customer.screenshot({path:".wrangler/screens/phase5b-customer.png",fullPage:true});
 console.log("PASS browser owner recovery and same-browser/new-device customer recovery; separate staff invitation and role UI");if(transport==="direct"){await customer.getByText("Live",{exact:true}).waitFor({timeout:10000});console.log("PASS direct browser WebSocket connected")}
 await staff.getByRole("button",{name:"Call next"}).first().click();await customer.getByText("It's your turn!",{exact:false}).first().waitFor({timeout:15000});await staff.getByRole("button",{name:"Start service"}).first().click();await staff.getByRole("button",{name:"Complete service"}).first().click();await wait(customer,"Your ticket is completed.");
 await staff.getByLabel("Walk-in service").selectOption("2");dropIssue=true;await staff.getByRole("button",{name:"Issue ticket"}).click();await staff.getByRole("heading",{name:"Pending action"}).waitFor();await staff.getByRole("alert").filter({hasText:"Action result not confirmed"}).waitFor({timeout:15000});
 // The persisted operation must survive a reload and the command key is reused.
 await staff.reload();await staff.getByRole("button",{name:"Retry pending action"}).click();await staff.getByRole("heading",{name:"Pending action"}).waitFor({state:"hidden",timeout:15000});
 await staff.getByRole("heading",{name:"Waiting queue"}).waitFor();await staff.locator("tbody tr").filter({hasText:"Q002"}).waitFor({timeout:15000});assert.equal(await staff.locator("tbody tr").filter({hasText:"Q002"}).count(),1);assert.equal(await staff.getByText("Q003",{exact:true}).count(),0);
 console.log("PASS lost issue response, reload and safe retry; end-to-end customer lifecycle");
 await customer.getByRole("button",{name:"Join another queue"}).click();await customer.getByRole("button",{name:/Order pickup/}).click();await customer.getByRole("button",{name:"Join queue"}).click();await wait(customer,"Q003");
 await owner.getByRole("button",{name:"Overview",exact:true}).click();await owner.getByRole("button",{name:"Manage services"}).click();
 await owner.getByRole("button",{name:"Close",exact:true}).first().click();await owner.getByRole("button",{name:"Open",exact:true}).first().waitFor();await owner.getByRole("button",{name:"Close",exact:true}).first().click();await owner.getByRole("button",{name:"Open",exact:true}).nth(1).waitFor();
 const newC=await ctx({width:390,height:844}),newCustomer=await newC.newPage();await newCustomer.goto(link);await newCustomer.getByRole("button",{name:"No services available"}).waitFor();assert.ok(await newCustomer.getByRole("button",{name:"No services available"}).isDisabled());
 await customer.getByText("No compatible counter currently open.",{exact:true}).waitFor();assert.equal(await customer.getByText("Your turn is approaching. Stay nearby.",{exact:true}).count(),0);
 console.log("PASS closed-counter admission and already-waiting status UI; no client errors",errors.length);assert.deepEqual(errors,[]);
 console.log("TRANSPORT="+transport);
}finally{await browser?.close();await mf?.dispose()}
