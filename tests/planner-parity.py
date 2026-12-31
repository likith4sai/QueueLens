"""Replay the browser-generated exogenous jobs using the original Python QueueSim.
No change to simulate.py or published evaluation artifacts.
"""
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"research"))
from simulate import QueueSim,EPOCH,HOUR
from datetime import datetime
class FixedJobs(QueueSim):
    def __init__(self,p,layout,jobs):
        self.jobs=jobs;self.index=0
        profile={"services":[(s["name"],s["minutes"],s["target"],1) for s in p["services"]]}
        super().__init__("planner-parity",profile,{},1,EPOCH,hours=p["hours"])
        self.counters=[{"id":i+1,"name":c["name"],"service_ids":c["skills"],"enabled":1} for i,c in enumerate(layout)]
    def plan(self):
        for j in self.jobs:self.schedule(j["at"],4,"arrival")
    def new_arrival(self):
        j=self.jobs[self.index];self.index+=1
        self.attempted+=1
        n=j["id"];t={"number":n,"service":j["service"],"status":"WAITING","duration":j["duration"],"delay":j["delay"],"no_show":j["noShow"],"source":"WALK_IN","joined":self.now,"counter":None}
        self.tickets[n]=t;self.waiting[n]=t
        self.emit("JOIN","staff",n,None,j["service"],{"source":"WALK_IN"})
        self.max_waiting=max(self.max_waiting,len(self.waiting))
        if j["patience"] is not None:self.schedule(self.now+j["patience"],2,"abandon",n)
def replay(case):
    q=FixedJobs(case["plan"],case["layout"],case["jobs"]);q.simulate()
    calls={};ends={}
    for e in q.events:
        if e["type"] in ("CALL","COMPLETE","CANCEL","NO_SHOW"):
            ms=round((datetime.fromisoformat(e["at"].replace("Z","+00:00"))-EPOCH).total_seconds()*1000)
            if e["type"]=="CALL":calls[e["ticket"]]=ms
            else:ends[e["ticket"]]=ms
    return [{"id":t["number"],"service":t["service"],"status":t["status"],"called":calls.get(t["number"]),"started":t.get("started"),"ended":ends.get(t["number"]),"counter":t["counter"]} for t in q.tickets.values()]
print(json.dumps([replay(c) for c in json.load(sys.stdin)]))
