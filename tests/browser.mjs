import {createRequire} from "node:module";import {readFileSync,mkdirSync} from "node:fs";import {resolve} from "node:path";import {openRuntime} from "./runtime.mjs";
const require=createRequire(import.meta.url),pw=require(process.env.QL_PLAYWRIGHT??"playwright");
const browser=await pw.chromium.launch({headless:true, args:["--no-sandbox"]});
let mf,context,origin="http://127.0.0.1:8771",mode="localhost",page;
async function newContext(opts={}){
 const c=await browser.newContext(opts);
 if(mode==="intercept"){
  await c.route("https://queuelens.test/**",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.pathname.startsWith("/api/")){
    const r=await mf.dispatchFetch("http://localhost"+u.pathname+u.search,{method:req.method(),headers:req.headers(),...(req.postData()?{body:req.postData()}: {})});
    await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
   }else{
    const files={"/":"index.html","/app.js":"app.js","/app.css":"app.css"};
    const file=files[u.pathname];if(!file)return route.fulfill({status:404,body:"not found"});
    await route.fulfill({status:200,contentType:file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":"text/html",body:readFileSync(resolve("public",file))});
   }
  });
  await c.routeWebSocket("wss://queuelens.test/**",socket=>socket.close());
 }
 return c;
}
async function wait(page,txt){await page.getByText(txt,{exact:false}).first().waitFor({timeout:15000})}
try{
 context=await newContext({viewport:{width:1440,height:900}});page=await context.newPage();
 try{if(process.env.QL_BROWSER_MODE==="intercept")throw Error("Using documented test routing");await page.goto(origin,{timeout:8000});await page.getByRole("button",{name:/Create workspace/}).waitFor({timeout:5000});}
 catch(e){console.log("LOCALHOST UNREACHABLE:",e.message.split("\n")[0]);await context.close();mode="intercept";origin="https://queuelens.test";mf=openRuntime();context=await newContext({viewport:{width:1440,height:900}});page=await context.newPage();await page.goto(origin);}
 page.on("pageerror",e=>console.error("PAGE ERROR:",e.message));
 await page.getByLabel("Workspace name").fill("Riverside Food Court");await page.getByRole("button",{name:/Create workspace/}).click();await wait(page,"Operations overview");await wait(page,"Service queues");
 mkdirSync(".wrangler/screens",{recursive:true});await page.screenshot({path:".wrangler/screens/manager.png",fullPage:true});
 await page.getByRole("button",{name:/Share queue/}).click();const link=await page.locator("a").filter({hasText:"?join="}).getAttribute("href");if(!link)throw Error("No join link");
 await page.locator("svg[aria-label='Join queue QR code']").waitFor();
 const customerContext=await newContext({viewport:{width:390,height:844}}),customer=await customerContext.newPage();await customer.goto(link);await wait(customer,"Choose your service");await customer.getByRole("button",{name:/Order pickup/}).click();await customer.getByRole("button",{name:"Join queue"}).click();await wait(customer,"Your ticket");await wait(customer,"Q001");await customer.screenshot({path:".wrangler/screens/customer.png",fullPage:true});
 await page.getByRole("button",{name:"Staff workspace"}).click();await wait(page,"Waiting queue");await page.getByRole("button",{name:"Call next"}).first().click();await wait(customer,"It's your turn!");await page.getByRole("button",{name:"Start service"}).first().click();await wait(customer,"Service in progress");await page.getByRole("button",{name:"Complete service"}).first().click();await wait(customer,"Your ticket is completed");
 await page.getByLabel("Walk-in service").selectOption("2");await page.getByRole("button",{name:"Issue ticket"}).click();await wait(page,"Q002");await page.getByRole("button",{name:"Call next"}).first().click();await page.getByRole("button",{name:"No-show"}).first().click();await wait(page,"No-show");
 await page.getByRole("button",{name:"Overview"}).click();await wait(page,"Service queues");await page.getByRole("button",{name:"Pause intake"}).click();await wait(page,"Intake paused");await page.getByRole("button",{name:"Resume intake"}).click();await wait(page,"Intake open");
 console.log("PASS: browser UI workflow, manager/staff/customer, QR link, join, call, service, complete, walk-in, no-show, intake. Transport="+mode);
 await customerContext.close();
}finally{await browser.close();if(mf)await mf.dispose()}


