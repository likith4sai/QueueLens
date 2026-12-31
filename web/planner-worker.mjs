import {comparePlan} from "../src/planner.mjs";
self.onmessage=e=>{try{self.postMessage({ok:true,result:comparePlan(e.data)})}catch(err){self.postMessage({ok:false,error:err.message})}};
