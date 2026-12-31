"""Counter allocation what-if experiment, reusing existing QueueSim unchanged."""
import argparse,hashlib,json,math,random,statistics
from pathlib import Path
from datetime import timedelta
from simulate import QueueSim, PROFILES, REGIMES, EPOCH, MIN, HOUR
PLANS={
 "baseline":{"label":"Current layout","skills":[[1],[2,3],[1,2,3]]},
 "cross_a":{"label":"Cross-train specialist A","skills":[[1,2,3],[2,3],[1,2,3]]},
 "cross_b":{"label":"Cross-train specialist B","skills":[[1],[1,2,3],[1,2,3]]},
 "cross_both":{"label":"Cross-train both specialists","skills":[[1,2,3],[1,2,3],[1,2,3]]},
 "extra_flex":{"label":"Add one flexible counter","skills":[[1],[2,3],[1,2,3],[1,2,3]]}
}
def run(domain,regime,seed,plan,split):
    profile=PROFILES[domain];settings=REGIMES[regime];skills=PLANS[plan]["skills"]
    q=QueueSim(f"optimization-{domain}-{regime}-{seed}-{plan}",profile,settings,seed,EPOCH+timedelta(days=200 if split=="planning" else 230))
    q.counters=[{"id":i+1,"name":f"Counter {i+1}","service_ids":s,"enabled":1} for i,s in enumerate(skills)]
    snap=q.simulate();tickets=list(q.tickets.values());states=snap["simulation"]["states"]
    # Compare exogenous joined cohort, not assignment outcomes. Random streams in QueueSim
    # generate patience independent of policies as well.
    signature=hashlib.sha256(json.dumps([(t["joined"],t["service"],t["duration"],t["delay"],t["no_show"],t["source"]) for t in tickets]).encode()).hexdigest()
    waits=[(t["started"]-t["joined"])/MIN for t in tickets if "started" in t]
    met=lambda t: "started" in t and t["started"]-t["joined"]<=profile["services"][t["service"]-1][2]*MIN
    svc=[]
    for i,s in enumerate(profile["services"],1):
        ts=[t for t in tickets if t["service"]==i];svc.append({"id":i,"name":s[0],"joins":len(ts),"within_target":sum(met(t) for t in ts)})
    serving=sum(min(t["duration"],q.end-t["started"])/MIN for t in tickets if "started" in t)
    scheduled=6*len(skills)-bool(settings.get("counter_pause"))
    return {"domain":domain,"regime":regime,"seed":seed,"split":split,"plan":plan,"attempts":q.attempted,"blocked":q.blocked,"joins":len(tickets),"starts":len(waits),"completed":states["COMPLETED"],"cancelled":states["CANCELLED"],"no_show":states["NO_SHOW"],"not_started_pending":states["WAITING"]+states["CALLED"],"in_service":states["IN_SERVICE"],"within_target":sum(met(t) for t in tickets),"waits":waits,"service":svc,"scheduled_hours":scheduled,"serving_minutes":serving,"peak_waiting":q.max_waiting,"signature":signature}
def agg(rows):
    sumk=lambda k:sum(r[k] for r in rows)
    n=sumk("joins");waits=sorted(w for r in rows for w in r["waits"]);hours=sumk("scheduled_hours")
    assert n==sum(sumk(k) for k in ("completed","cancelled","no_show","not_started_pending","in_service"))
    services=[]
    for i in range(3):
        s=[r["service"][i] for r in rows];j=sum(x["joins"] for x in s);m=sum(x["within_target"] for x in s)
        services.append({"name":s[0]["name"],"joins":j,"target_rate":m/j if j else None})
    return {"runs":len(rows),"joins":n,"attempts":sumk("attempts"),"blocked":sumk("blocked"),"starts":sumk("starts"),"completed":sumk("completed"),"completion_rate":sumk("completed")/n,"target_rate":sumk("within_target")/n,"cancel_rate":sumk("cancelled")/n,"no_show_rate":sumk("no_show")/n,"pending_rate":(sumk("not_started_pending")+sumk("in_service"))/n,"mean_wait":statistics.mean(waits) if waits else None,"p90_wait":waits[math.ceil(.9*len(waits))-1] if waits else None,"staff_hours_per_run":hours/len(rows),"serving_hours_per_run":sumk("serving_minutes")/60/len(rows),"completed_per_staff_hour":sumk("completed")/hours,"mean_peak_waiting":statistics.mean(r["peak_waiting"] for r in rows),"services":services}
def select(planning,allow_extra):
    keys=[k for k in PLANS if allow_extra or k!="extra_flex"]
    return max(keys,key=lambda k:(planning[k]["target_rate"],planning[k]["completion_rate"],-planning[k]["staff_hours_per_run"]))
def ci(base,cand):
    assert [r["seed"] for r in base]==[r["seed"] for r in cand]
    diffs=[(b["within_target"]-a["within_target"],a["joins"]) for a,b in zip(base,cand)]
    rng=random.Random(449127);vals=[]
    for _ in range(1000):
        sel=rng.choices(diffs,k=len(diffs));vals.append(sum(x[0] for x in sel)/sum(x[1] for x in sel))
    vals.sort();return [vals[24],vals[974]]
def experiment(out):
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    results={};records=[]
    for di,domain in enumerate(PROFILES):
        results[domain]={}
        for ri,regime in enumerate(("normal","peak","surge")):
            partitions={}
            for si,(split,n) in enumerate((("planning",6),("audit",8))):
                by={k:[] for k in PLANS}
                for rep in range(n):
                    seed=71000000+di*1000000+ri*100000+si*50000+rep*101
                    matched=[run(domain,regime,seed,k,split) for k in PLANS]
                    assert len({(r["attempts"],r["blocked"],r["joins"],r["signature"]) for r in matched})==1
                    for r in matched:by[r["plan"]].append(r);records.append(r)
                partitions[split]=by
            planning={k:agg(v) for k,v in partitions["planning"].items()}
            picks={key:select(planning,allow) for key,allow in (("same_staff",False),("extra_allowed",True))}
            audit={k:agg(v) for k,v in partitions["audit"].items()}
            recommendations={}
            for key,k in picks.items():
                base=audit["baseline"];a=audit[k];delta=a["target_rate"]-base["target_rate"]
                interval=ci(partitions["audit"]["baseline"],partitions["audit"][k])
                checks={"target_gain_2pp":delta>=.02,"positive_ci":interval[0]>0,"completion_guard":a["completion_rate"]>=base["completion_rate"]-.02,"service_guard":all(x["target_rate"] is not None and y["target_rate"] is not None and x["target_rate"]>=y["target_rate"]-.05 for x,y in zip(a["services"],base["services"]))}
                passed=k!="baseline" and all(checks.values())
                recommendations[key]={"planning_pick":k,"recommended":k if passed else "baseline","gate_passed":passed,"target_delta":delta,"ci":interval,"checks":checks}
            results[domain][regime]={"planning":planning,"audit":audit,"recommendations":recommendations}
            print(domain,regime,{k:(v["recommended"],round(v["target_delta"]*100,2)) for k,v in recommendations.items()},flush=True)
    # Keep per-run outcomes (including observed wait samples) for reproducibility and audit.
    (out/"runs.json").write_text(json.dumps({"dataset_kind":"SIMULATED","runs":records},separators=(",",":"))+"\n",encoding="utf-8")
    summary={"dataset_kind":"SIMULATED","version":1,"planning_seeds":6,"audit_seeds":8,"run_count":len(records),"plans":PLANS,"domains":{k:{"name":v["name"],"services":[s[0] for s in v["services"]],"base_rate":v["rate"],"targets":[s[2] for s in v["services"]]} for k,v in PROFILES.items()},"results":results}
    (out/"summary.json").write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8")
    print("Completed",len(records),"policy runs")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--out",default="data/optimization-v1");a=p.parse_args();experiment(a.out)
