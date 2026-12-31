import {createRequire} from "node:module";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {mkdirSync} from "node:fs";
const require=createRequire(import.meta.url),nm=process.env.QL_NODE_MODULES;
const {Miniflare,convertV4MiniflareOptions}=require(process.env.QL_MINIFLARE??"miniflare");
const esbuild=require(nm?resolve(nm,"esbuild"):"esbuild");
const root=fileURLToPath(new URL("../",import.meta.url));
export function openRuntime({legacy=true,persistence=".wrangler/phase1b-test",assets=false,port=0,pilotCode=null,disabled=false,source="src/worker.mjs"}={}){
 // Mimic Wrangler's module bundling without network installation.
 const scriptPath=resolve(root,".wrangler/test-worker-"+process.pid+".mjs");mkdirSync(resolve(root,".wrangler"),{recursive:true});
 esbuild.buildSync({entryPoints:[resolve(root,source)],outfile:scriptPath,bundle:true,format:"esm",platform:"neutral",target:"es2022",external:["cloudflare:workers"]});
 const options=convertV4MiniflareOptions({name:"queuelens-local",host:"127.0.0.1",port,modules:true,scriptPath,compatibilityDate:"2026-12-08",cf:false,bindings:pilotCode?{QL_RELEASE:"pilot",QL_CREATION_CODE:pilotCode}:disabled?{}:{PHASE1A_LOCAL:"1",...(legacy?{QL_LEGACY_TEST:"1"}:{})},durableObjects:{QUEUES:{className:"Workspace",useSQLite:true},...(pilotCode?{RELEASE_GATE:{className:"ReleaseGate",useSQLite:true}}:{})},...(assets?{assets:{directory:resolve(root,"public"),binding:"ASSETS",runWorkerFirst:true}}:{})});
 if(assets){options.workers[0].config.assets.runWorkerFirst=true;options.workers[0].config.assets.hasUserWorker=true;}
 options.resourcePersistencePath=resolve(root,persistence);return new Miniflare(options);
}
