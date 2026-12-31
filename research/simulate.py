"""QueueLens v1 synthetic queue simulator. All parameters are illustrative assumptions."""
import argparse, datetime as dt, heapq, json, math, random
from pathlib import Path

# Mean service minutes, waiting patience minutes, mix and approximate hourly demand.
PROFILES = {
    "food": {"name":"Food court","services":[("Order pickup",3,12,.50),("New order",5,15,.35),("Assistance",6,20,.15)],"rate":25,"patience":19},
    "bank": {"name":"Bank branch","services":[("General banking",6,18,.45),("Accounts",10,25,.30),("Cash desk",4,15,.25)],"rate":18,"patience":25},
    "campus": {"name":"University","services":[("Student services",6,20,.45),("Admissions",9,25,.30),("Documents",4,15,.25)],"rate":19,"patience":25},
    "salon": {"name":"Salon","services":[("Haircut",17,35,.55),("Styling",24,45,.25),("Consultation",7,20,.20)],"rate":7,"patience":35},
    "event": {"name":"Event centre","services":[("Registration",3,12,.65),("Entry support",4,15,.25),("Information",5,16,.10)],"rate":38,"patience":15},
}
REGIMES = {
    "normal": {"multipliers":[.65,1.10,1.00,1.20,.90,.65], "cv":.50,"no_show":.02},
    "peak": {"multipliers":[.70,1.35,1.65,1.50,1.00,.70], "cv":.75,"no_show":.04},
    "variable": {"multipliers":[1.00,1.30,1.30,.90,1.40,.75], "cv":.90,"no_show":.06,"counter_pause":True},
    "surge": {"multipliers":[.70,1.70,2.20,1.85,1.20,.60], "cv":1.10,"no_show":.08,"counter_pause":True,"intake_pause":True},
}
MIN=60000; HOUR=60*MIN
EPOCH=dt.datetime(2026,1,5,9,tzinfo=dt.timezone.utc)
def lognormal(rng,mean,cv):
    sigma=math.sqrt(math.log1p(cv*cv))
    return max(1,round(rng.lognormvariate(math.log(mean)-sigma*sigma/2,sigma)*MIN))
def stamp(base,ms):
    return (base+dt.timedelta(milliseconds=ms)).isoformat(timespec="milliseconds").replace("+00:00","Z")

class QueueSim:
    """Calendar-queue simulation; FCFS oldest compatible ticket; independent RNG streams."""
    def __init__(self,run,profile,regime,seed,base,hours=6,analytic=False):
        self.run=run; self.profile=profile; self.regime=regime; self.seed=seed; self.base=base
        self.end=hours*HOUR; self.analytic=analytic
        self.arrivals=random.Random(seed+1000003); self.mix=random.Random(seed+2000003)
        self.duration=random.Random(seed+3000003); self.patience=random.Random(seed+4000003)
        self.response=random.Random(seed+5000003)
        self.events=[]; self.calendar=[];self.sequence=0; self.now=0
        self.tickets={};self.waiting={};self.occupied={};self.draining=set();self.accepting=True
        self.attempted=0;self.blocked=0;self.max_waiting=0;self.next_ticket=1
        self.services=[{"id":i+1,"name":s[0],"minutes":s[1],"target":s[2],"enabled":1} for i,s in enumerate(profile["services"])]
        if analytic:
            self.counters=[{"id":1,"name":"C1","service_ids":[1],"enabled":1}]
        else:
            self.counters=[{"id":1,"name":"Specialist A","service_ids":[1],"enabled":1},{"id":2,"name":"Specialist B","service_ids":[2,3],"enabled":1},{"id":3,"name":"Flexible","service_ids":[1,2,3],"enabled":1}]
    def emit(self,typ,actor,ticket=None,counter=None,service=None,detail=None):
        # JSON serialization makes configuration snapshots immutable by value.
        self.events.append({"revision":len(self.events)+1,"type":typ,"actor":actor,"ticket":ticket,"counter":counter,"service":service,"at":stamp(self.base,self.now),"detail":json.dumps(detail,separators=(",",":")) if detail is not None else None,"schema_version":2})
    def config(self,typ="CONFIG_SNAPSHOT",counter=None):
        self.emit(typ,"system" if typ=="CONFIG_SNAPSHOT" else "manager",counter=counter,detail={"accepting":self.accepting,"services":self.services,"counters":self.counters})
    def schedule(self,when,priority,kind,payload=None):
        self.sequence+=1;heapq.heappush(self.calendar,(when,priority,self.sequence,kind,payload))
    def plan(self):
        # Independent Poisson streams within each one-hour segment.
        for hour in range(self.end//HOUR):
            rate=self.profile["rate"]*self.regime["multipliers"][hour%len(self.regime["multipliers"])]
            ms=hour*HOUR
            while True:
                ms+=max(1,round(self.arrivals.expovariate(rate/HOUR)))
                if ms>=(hour+1)*HOUR:break
                self.schedule(ms,4,"arrival")
        if self.regime.get("counter_pause"):
            self.schedule(2*HOUR,3,"close",3);self.schedule(3*HOUR,3,"open",3)
        if self.regime.get("intake_pause"):
            self.schedule(3*HOUR+15*MIN,3,"pause");self.schedule(3*HOUR+25*MIN,3,"resume")
    def counter(self,c):
        return next(x for x in self.counters if x["id"]==c)
    def new_arrival(self):
        self.attempted+=1
        # Draw exogenous attributes even when intake is paused so seeds remain comparable.
        choices=self.profile["services"]; i=self.mix.choices(range(len(choices)),weights=[s[3] for s in choices],k=1)[0]; service=i+1
        duration=max(1,round(self.duration.expovariate(1/(choices[i][1]*MIN)))) if self.analytic else lognormal(self.duration,choices[i][1],self.regime["cv"])
        patience=None if self.analytic else lognormal(self.patience,self.profile["patience"],.7)
        delay=0 if self.analytic else self.response.randint(5000,30000)
        no_show=False if self.analytic else self.response.random()<self.regime["no_show"]
        source="VIRTUAL" if self.mix.random()<.75 else "WALK_IN"
        if not self.accepting:self.blocked+=1;return
        n=self.next_ticket;self.next_ticket+=1;t={"number":n,"service":service,"status":"WAITING","duration":duration,"delay":delay,"no_show":no_show,"source":source,"joined":self.now,"counter":None}
        self.tickets[n]=t;self.waiting[n]=t
        self.emit("JOIN","guest" if source=="VIRTUAL" else "staff",n,None,service,{"source":source})
        self.max_waiting=max(self.max_waiting,len(self.waiting))
        if patience is not None:self.schedule(self.now+patience,2,"abandon",n)
    def assign(self):
        # Counter order is deterministic. Recheck waiting list after each assignment.
        for c in self.counters:
            cid=c["id"]
            if not c["enabled"] or cid in self.occupied or cid in self.draining:continue
            n=next((n for n,t in self.waiting.items() if t["service"] in c["service_ids"]),None)
            if n is None:continue
            t=self.waiting.pop(n);t["status"]="CALLED";t["counter"]=cid;self.occupied[cid]=n
            self.emit("CALL","staff",n,cid,t["service"])
            self.schedule(self.now+t["delay"],1,"no_show" if t["no_show"] else "start",n)
    def release(self,cid):
        del self.occupied[cid]
        if cid in self.draining:
            self.draining.remove(cid);self.counter(cid)["enabled"]=0;self.config("COUNTER_OPEN",cid)
    def process(self,kind,p):
        if kind=="arrival":self.new_arrival();return
        if kind in ("close","open"):
            c=self.counter(p)
            if kind=="close":
                if p in self.occupied:self.draining.add(p)
                elif c["enabled"]:c["enabled"]=0;self.config("COUNTER_OPEN",p)
            else:
                self.draining.discard(p)
                if not c["enabled"]:c["enabled"]=1;self.config("COUNTER_OPEN",p)
            return
        if kind in ("pause","resume"):
            self.accepting=kind=="resume";self.config("INTAKE");return
        t=self.tickets[p];cid=t["counter"];s=t["service"]
        if kind=="abandon":
            if t["status"]!="WAITING":return
            self.waiting.pop(p);t["status"]="CANCELLED";self.emit("CANCEL","guest" if t["source"]=="VIRTUAL" else "staff",p,None,s);return
        if kind=="start":
            assert t["status"]=="CALLED"
            t["status"]="IN_SERVICE";t["started"]=self.now;self.emit("START","staff",p,cid,s);self.schedule(self.now+t["duration"],0,"complete",p);return
        if kind=="complete":
            assert t["status"]=="IN_SERVICE";t["status"]="COMPLETED";self.emit("COMPLETE","staff",p,cid,s);self.release(cid);return
        if kind=="no_show":
            assert t["status"]=="CALLED";t["status"]="NO_SHOW";self.emit("NO_SHOW","staff",p,cid,s);self.release(cid);return
        raise AssertionError(kind)
    def simulate(self):
        self.config();self.plan()
        # Finish all events at one timestamp before assigning; zero-delay calls scheduled
        # by assign are processed before advancing to the next timestamp.
        while self.calendar and self.calendar[0][0]<=self.end:
            self.now=self.calendar[0][0]
            while self.calendar and self.calendar[0][0]==self.now:
                _,_,_,kind,p=heapq.heappop(self.calendar);self.process(kind,p)
            self.assign()
        counts={s:sum(t["status"]==s for t in self.tickets.values()) for s in ["WAITING","CALLED","IN_SERVICE","COMPLETED","CANCELLED","NO_SHOW"]}
        assert self.attempted==self.blocked+len(self.tickets)
        assert sum(counts.values())==len(self.tickets)
        assert len(self.events)<=20000 or self.analytic
        return {"dataset_kind":"SIMULATED","workspace_id":self.run,"until":len(self.events),"as_of":stamp(self.base,self.end),"events":self.events,
                "simulation":{"seed":self.seed,"attempted_arrivals":self.attempted,"blocked_intake":self.blocked,"joined":len(self.tickets),"max_waiting":self.max_waiting,"states":counts,"horizon_hours":self.end/HOUR}}

def plan_runs():
    runs=[]
    # Chronological, whole-run and scenario-family separation. Event centre entirely held out.
    schedule=[("train",["food","bank","campus","salon"],["normal","peak"],3,0),
              ("validation",["food","bank","campus","salon"],["variable"],2,40),
              ("test",["food","bank","campus","salon"],["surge"],2,70),
              ("test",["event"],["normal","peak","surge"],2,85)]
    index=0
    for split,domains,regimes,reps,offset in schedule:
        for domain in domains:
            for regime in regimes:
                for rep in range(reps):
                    index+=1
                    seed=20260300+index*7919
                    base=EPOCH+dt.timedelta(days=offset+rep)
                    runs.append({"run_id":f"{split}-{domain}-{regime}-{rep+1:02}","split":split,"domain":domain,"regime":regime,"replicate":rep+1,"seed":seed,"start_utc":stamp(base,0)})
    return runs

def generate(out):
    out=Path(out); raw=out/"snapshots";raw.mkdir(parents=True,exist_ok=True)
    runs=plan_runs(); manifest=[]
    for r in runs:
        base=dt.datetime.fromisoformat(r["start_utc"].replace("Z","+00:00"))
        snap=QueueSim(r["run_id"],PROFILES[r["domain"]],REGIMES[r["regime"]],r["seed"],base).simulate()
        snap["simulation"].update(r)
        path=raw/(r["run_id"]+".json")
        path.write_text(json.dumps(snap,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
        manifest.append({**r,**snap["simulation"],"snapshot":str(path.relative_to(out)).replace("\\","/"),"event_count":snap["until"],"as_of":snap["as_of"]})
    (out/"manifest.json").write_text(json.dumps({"dataset_kind":"SIMULATED","dataset_version":"queuelens-synthetic-v1","engine":"python-heapq-des","profiles":PROFILES,"regimes":REGIMES,"runs":manifest},indent=2)+"\n",encoding="utf-8")
    print(f"Generated {len(runs)} independent runs; {sum(x['joined'] for x in manifest)} joins; {sum(x['event_count'] for x in manifest)} events.")

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--out",default="data/synthetic-v1");args=p.parse_args();generate(args.out)

