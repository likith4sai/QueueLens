"""QueueLens 3A: fit only historical baselines on training runs; compare held-out runs."""
import argparse,csv,datetime as dt,hashlib,json,math,statistics
from collections import defaultdict,Counter
from pathlib import Path

def load(p):
    with p.open(encoding="utf-8-sig",newline="") as f:return list(csv.DictReader(f))
def n(v):
    return float(v) if v not in ("",None) else None
def ts(s):
    return dt.datetime.fromisoformat(s.replace("Z","+00:00"))
def median(xs):return statistics.median(xs)
def pct_rank(xs,q):
    return sorted(xs)[max(0,math.ceil(len(xs)*q)-1)] if xs else None
def metrics(values):
    if not values:return {"n":0,"mae":None,"rmse":None,"p90_abs_error":None,"bias":None}
    d=[pred-y for pred,y in values];absd=list(map(abs,d))
    return {"n":len(d),"mae":sum(absd)/len(d),"rmse":math.sqrt(sum(x*x for x in d)/len(d)),"p90_abs_error":pct_rank(absd,.9),"bias":sum(d)/len(d)}

class History:
    def __init__(self,rows,keyfn,y,smallest):
        self.group=defaultdict(list);self.smallest=smallest
        for r in rows:
            assert r["split"]=="train"
            for key in keyfn(r):self.group[key].append(float(r[y]))
        self.fitted={key:{"median":median(xs),"n":len(xs)} for key,xs in self.group.items()}
    def predict(self,keys):
        for key in keys:
            v=self.fitted.get(key)
            if v and (v["n"]>=self.smallest or key==("global",)):return v["median"],"/".join(key[:1])
        raise ValueError("No training data")
    def artifact(self):
        return [{"key":list(k),**v} for k,v in sorted(self.fitted.items())]

def eta_keys(r):
    return [("domain_service_daypart",r["domain"],r["service_id"],str(int(r["utc_hour"])//4)),("domain_service",r["domain"],r["service_id"]),("global",)]
def demand_keys(r):
    return [("domain_service_slot",r["domain"],r["service_id"],r["utc_hour"],r["utc_minute"]),("domain_service",r["domain"],r["service_id"]),("global",)]
def verify(rows,manifest,label):
    seen=set()
    runs={r["run_id"]:r for r in manifest["runs"]}
    for r in rows:
        run=runs[r["workspace_id"]]
        assert r["dataset_kind"]=="SIMULATED" and r["split"]==run["split"] and r["domain"]==run["domain"] and r["regime"]==run["regime"]
        assert int(r["seed"])==run["seed"] and ts(r["label_available_at"])<=ts(run["as_of"])
        if label=="wait_seconds":
            key=(r["workspace_id"],r["ticket_number"])
            assert ts(r["label_available_at"])>=ts(r["joined_at"]) and abs((ts(r["label_available_at"])-ts(r["joined_at"])).total_seconds()-float(r[label]))<.002
        else:
            key=(r["workspace_id"],r["service_id"],r["bucket_start_utc"])
            assert ts(r["label_available_at"])==ts(r["bucket_end_utc"]) and (ts(r["bucket_end_utc"])-ts(r["bucket_start_utc"])).total_seconds()==900
        assert key not in seen and float(r[label])>=0;seen.add(key)
def write_csv(path,rows,fields):
    with path.open("w",encoding="utf-8",newline="") as f:
        w=csv.DictWriter(f,fieldnames=fields,extrasaction="ignore");w.writeheader();w.writerows(rows)

def compare(rows,predictors,yfield,unit):
    output=[];report={};keys=list(predictors)
    for r in rows:
        if r["split"]=="train":continue
        y=float(r[yfield]);preds={};source={}
        for key,fn in predictors.items():
            pred,where=fn(r);preds[key]=pred;source[key]=where
        output.append({**r,"actual":y,**preds,**{k+"_source":source[k] for k in keys}})
    for split in ("validation","test"):
        all_rows=[r for r in output if r["split"]==split]
        common=[r for r in all_rows if all(r[k] is not None for k in keys)]
        entry={"all_rows":len(all_rows),"common_rows":len(common),"common_coverage":len(common)/len(all_rows) if all_rows else None,"unit":unit,
               "models":{},"groups":{}}
        for key in keys:
            eligible=[r for r in all_rows if r[key] is not None]
            entry["models"][key]={"coverage":len(eligible)/len(all_rows) if all_rows else None,"all_eligible":metrics([(r[key],r["actual"]) for r in eligible]),"common":metrics([(r[key],r["actual"]) for r in common]),
                                  "fallback_counts":dict(Counter(r[key+"_source"] for r in eligible))}
        for field in ("domain","regime","workspace_id"):
            entry["groups"][field]={}
            for group in sorted({r[field] for r in common}):
                g=[r for r in common if r[field]==group];entry["groups"][field][group]={k:metrics([(r[k],r["actual"]) for r in g]) for k in keys}
        report[split]=entry
    return report,output

def execute(out):
    out=Path(out); manifest=json.loads((out/"manifest.json").read_text(encoding="utf-8"))
    runs=manifest["runs"];assert len({r["run_id"] for r in runs})==len(runs)==len({r["seed"] for r in runs})
    splits={s:[r for r in runs if r["split"]==s] for s in ("train","validation","test")}
    assert max(ts(r["as_of"]) for r in splits["train"])<min(ts(r["start_utc"]) for r in splits["validation"])
    assert max(ts(r["as_of"]) for r in splits["validation"])<min(ts(r["start_utc"]) for r in splits["test"])
    assert not ({r["domain"] for r in splits["train"]}&{"event"})
    eta=load(out/"eta.csv");demand=load(out/"demand.csv");tickets=load(out/"tickets.csv");verify(eta,manifest,"wait_seconds");verify(demand,manifest,"arrivals")
    fit_eta=History([r for r in eta if r["split"]=="train"],eta_keys,"wait_seconds",15)
    fit_demand=History([r for r in demand if r["split"]=="train"],demand_keys,"arrivals",3)
    # ETA calculations are seconds. Baseline features in original pipeline are minutes.
    def mins(r,key):
        v=n(r[key]);return (None if v is None else v*60,"configured")
    eta_methods={"historical_median":lambda r:fit_eta.predict(eta_keys(r)),"queue_depth":lambda r:mins(r,"baseline_wait_minutes"),"workload":lambda r:mins(r,"workload_wait_minutes")}
    demand_methods={"historical_slot_median":lambda r:fit_demand.predict(demand_keys(r)),"last_bucket":lambda r:(n(r["lag1_arrivals"]),"prior_bucket"),"rolling4":lambda r:(n(r["rolling4_arrivals"]),"prior_four_buckets")}
    eta_report,eta_preds=compare(eta,eta_methods,"wait_seconds","seconds")
    demand_report,demand_preds=compare(demand,demand_methods,"arrivals","customers/15min")
    write_csv(out/"eta_baseline_predictions.csv",eta_preds,["dataset_kind","workspace_id","split","domain","regime","ticket_number","joined_at","label_available_at","actual",*eta_methods,*[x+"_source" for x in eta_methods]])
    write_csv(out/"demand_baseline_predictions.csv",demand_preds,["dataset_kind","workspace_id","split","domain","regime","service_id","bucket_start_utc","label_available_at","actual",*demand_methods,*[x+"_source" for x in demand_methods]])
    (out/"historical_baselines.json").write_text(json.dumps({"fit_split":"train","eta_min_group":15,"demand_min_group":3,"eta":fit_eta.artifact(),"demand":fit_demand.artifact()},indent=2)+"\n",encoding="utf-8")
    split_summary={}
    for s,rs in splits.items():
        tt=[r for r in tickets if r["split"]==s];ee=[r for r in eta if r["split"]==s];dd=[r for r in demand if r["split"]==s]
        assert len(ee)==sum(r["status"] in ("COMPLETED","IN_SERVICE") for r in tt)
        split_summary[s]={"runs":len(rs),"joins":len(tt),"eta_rows":len(ee),"demand_rows":len(dd),"states":dict(Counter(r["status"] for r in tt)),"scenario_families":sorted({r["domain"]+"/"+r["regime"] for r in rs})}
    report={"dataset_kind":"SIMULATED","dataset_version":"queuelens-synthetic-v1","label":"join-to-service-start seconds, served cases only","splits":split_summary,"eta":eta_report,"demand":demand_report,"warning":"Synthetic assumptions, not physical-business performance; no learned ML model or real-world validation."}
    (out/"baselines.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    print("Split summary:",json.dumps(split_summary))
    for section in ("eta","demand"):
        for s in ("validation","test"):
            a=report[section][s];print(section,s,"common rows",a["common_rows"],"MAE", {k:round(v["common"]["mae"],3) if v["common"]["mae"] is not None else None for k,v in a["models"].items()})
    # Hash every input and generated artifact (excluding the checksum file itself).
    files=sorted(p for p in out.rglob("*") if p.is_file() and p.name!="integrity.json")
    checks={str(p.relative_to(out)).replace("\\","/"):hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
    (out/"integrity.json").write_text(json.dumps({"sha256":checks},indent=2)+"\n",encoding="utf-8")

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--out",default="data/synthetic-v1");args=p.parse_args();execute(args.out)

