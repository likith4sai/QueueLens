/* Verified loopback-only preview for local usage, no legacy test bearer mode. */
import {openRuntime} from "../tests/runtime.mjs";
const port=Number(process.env.QL_PORT||8771);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("QL_PORT must be an integer from 1024 to 65535.");
const mf=openRuntime({legacy:false,assets:true,port,persistence:".wrangler/local-preview-v5b"});
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await mf.dispose()}
process.on("SIGINT",()=>{void stop()});process.on("SIGTERM",()=>{void stop()});
try{const url=await mf.ready;console.log("QueueLens local preview: "+url.origin);console.log("Local SQLite data: .wrangler/local-preview-v5b. Press Ctrl+C to stop.");}
catch(e){await stop();throw e}
