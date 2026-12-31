"""Train/lock, then evaluate locked models on v1 test and independently generated audit."""
import argparse,csv,hashlib,json,sys,platform
from pathlib import Path
from collections import defaultdict
import numpy as np
from baselines import History,eta_keys,demand_keys,metrics,verify,ts
from ml_models import FEATURES,TARGETS,CANDIDATES,features,fit,predict
ROOT=Path(__file__).resolve().parent.parent
BASE=ROOT/"data/synthetic-v1"; OUT=ROOT/"data/ml-v1"; AUDIT=ROOT/"data/audit-v1"
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def dump(p,obj):Path(p).write_text(json.dumps(obj,indent=2,allow_nan=False)+"\n",encoding="utf-8")
def read(p):return json.loads(Path(p).read_text(encoding="utf-8"))
def rows(path,task,splits):
    with (path/(task+".csv")).open(encoding="utf-8-sig",newline="") as f:
        return [r for r in csv.DictReader(f) if r["split"] in splits]
def fnum(x):return float(x) if x not in ("",None) else None
def hist(task,train):return History(train,eta_keys if task=="eta" else demand_keys,TARGETS[task],15 if task=="eta" else 3)
def historical_predict(artifact,keys,minimum):
    for key in keys:
        v=artifact.get(key)
        if v and (v["n"]>=minimum or key==("global",)):return v["median"]
    raise ValueError("missing global baseline")
def baselines(task,row,history):
    h=historical_predict(history,eta_keys(row) if task=="eta" else demand_keys(row),15 if task=="eta" else 3)
    if task=="eta":
        q=fnum(row["baseline_wait_minutes"]);w=fnum(row["workload_wait_minutes"])
        return {"historical_median":h,"queue_depth":q*60 if q is not None else None,"workload":w*60 if w is not None else None}
    return {"historical_slot_median":h,"last_bucket":fnum(row["lag1_arrivals"]),"rolling4":fnum(row["rolling4_arrivals"])}
def cohort(task,rs,history):
    elig=[];X=[];bs=[]
    for r in rs:
        x=features(r,task);b=baselines(task,r,history)
        if x is not None and all(v is not None for v in b.values()):elig.append(r);X.append(x);bs.append(b)
    assert elig
    return elig,np.asarray(X),np.array([float(r[TARGETS[task]]) for r in elig]),bs
def measure(pred,y):return metrics(list(zip(map(float,pred),map(float,y))))
def mapping(artifact):return {tuple(x["key"]):x for x in artifact}
def comparisons(y,bs,p):
    vals={k:measure([r[k] for r in bs],y) for k in bs[0]}
    vals["selected_model"]=measure(p,y)
    return vals
def selection():
    OUT.mkdir(exist_ok=True)
    source=read(BASE/"integrity.json")["sha256"]
    input_hashes={k:digest(BASE/k) for k in ("eta.csv","demand.csv","manifest.json")}
    assert all(source[k]==v for k,v in input_hashes.items())
    manifest=read(BASE/"manifest.json")
    models={};report={}
    for task in FEATURES:
        train=rows(BASE,task,{"train"});val=rows(BASE,task,{"validation"})
        verify(train+val,manifest,TARGETS[task])
        assert all(r["split"]=="train" for r in train) and all(r["split"]=="validation" for r in val)
        history=hist(task,train).artifact();hm=mapping(history)
        tr,X,y,_=cohort(task,train,hm);va,V,z,bs=cohort(task,val,hm)
        scores={};best=None;selected=None
        for name in CANDIDATES:
            model=fit(name,X,y)
            stats=measure(predict(model,V),z);scores[name]=stats
            print(task,name,"val MAE",round(stats["mae"],4),flush=True)
            if best is None or stats["mae"]<best:best=stats["mae"];selected=(name,model)
        name,model=selected;p=predict(model,V)
        models[task]={"name":name,"features":FEATURES[task],"target":TARGETS[task],"model":model,
                      "train_min":X.min(axis=0).tolist(),"train_max":X.max(axis=0).tolist(),"history":history}
        report[task]={"selected":name,"train_total":len(train),"train_eligible":len(tr),"validation_total":len(val),"validation_eligible":len(va),"candidates":scores,"validation":comparisons(z,bs,p)}
    dump(OUT/"models.json",{"schema_version":1,"dataset_kind":"SIMULATED","models":models})
    lock={"selection_rule":"minimum validation MAE, fixed candidate order","protocol_sha256":digest(ROOT/"research/protocol-3b.md"),"artifact_sha256":digest(OUT/"models.json"),"input_sha256":input_hashes,"numpy":np.__version__,"python":platform.python_version(),"tasks":report}
    dump(OUT/"selection.json",lock)
    print("Model artifact and validation choice locked:",lock["artifact_sha256"],flush=True)

def bootstrap(rs,base,pred,y):
    by=defaultdict(list)
    for i,r in enumerate(rs):by[r["workspace_id"]].append(i)
    a=np.abs(np.array(base)-y)-np.abs(pred-y)
    totals=np.array([a[idx].sum() for idx in by.values()]);counts=np.array([len(idx) for idx in by.values()])
    rng=np.random.default_rng(72421);draw=rng.integers(0,len(totals),size=(1000,len(totals)))
    result=totals[draw].sum(axis=1)/counts[draw].sum(axis=1)
    return [float(x) for x in np.quantile(result,[.025,.975])]
def eval_set(task,rs,artifact):
    elig,X,y,bs=cohort(task,rs,mapping(artifact["history"]))
    p=predict(artifact["model"],X);summary=comparisons(y,bs,p)
    strongest=min((k for k in bs[0]),key=lambda k:summary[k]["mae"])
    improvement=1-summary["selected_model"]["mae"]/summary[strongest]["mae"] if summary[strongest]["mae"] else 0
    groups={}
    for col in ("domain","regime","workspace_id"):
        groups[col]={}
        for v in sorted({r[col] for r in elig}):
            idx=np.array([i for i,r in enumerate(elig) if r[col]==v])
            groups[col][v]=comparisons(y[idx],[bs[i] for i in idx],p[idx])
    supported=((X>=np.array(artifact["train_min"])-1e-9)&(X<=np.array(artifact["train_max"])+1e-9)).all(axis=1)
    result={"total":len(rs),"eligible":len(elig),"coverage":len(elig)/len(rs),"in_training_feature_range":int(supported.sum()),"metrics":summary,"strongest_baseline":strongest,"relative_mae_improvement":improvement,"group_metrics":groups,"paired_run_bootstrap_95ci_delta_mae":bootstrap(elig,[r[strongest] for r in bs],p,y)}
    predictions=[{"workspace_id":r["workspace_id"],"split":r["split"],"domain":r["domain"],"regime":r["regime"],"row_id":r.get("ticket_number",r.get("bucket_start_utc")),"service_id":r["service_id"],"y":float(y[i]),**bs[i],"selected_model":float(p[i]),"in_training_feature_range":bool(supported[i])} for i,r in enumerate(elig)]
    # Deterministically sample across the eligible cohort, including edge cases.
    idx=np.linspace(0,len(elig)-1,min(64,len(elig)),dtype=int)
    examples=[{"features":{k:float(X[i,j]) for j,k in enumerate(FEATURES[task])},"expected":float(p[i]),"supported":bool(supported[i])} for i in idx]
    return result,predictions,examples
def evaluate():
    lock=read(OUT/"selection.json");assert digest(OUT/"models.json")==lock["artifact_sha256"]
    assert digest(ROOT/"research/protocol-3b.md")==lock["protocol_sha256"]
    assert all(digest(BASE/k)==v for k,v in lock["input_sha256"].items())
    art=read(OUT/"models.json")["models"]
    base_man=read(BASE/"manifest.json");audit_man=read(AUDIT/"manifest.json")
    assert audit_man["selection_artifact_sha256"]==lock["artifact_sha256"]
    assert {r["seed"] for r in base_man["runs"]}.isdisjoint({r["seed"] for r in audit_man["runs"]})
    assert max(ts(r["as_of"]) for r in base_man["runs"])<min(ts(r["start_utc"]) for r in audit_man["runs"])
    assert len(audit_man["runs"])==len({r["seed"] for r in audit_man["runs"]})==30
    summary={"dataset_kind":"SIMULATED","selection_sha256":lock["artifact_sha256"],"audit_runs":len(audit_man["runs"]),"audit_joins":sum(r["joined"] for r in audit_man["runs"]),"audit_events":sum(r["event_count"] for r in audit_man["runs"]),"tasks":{}}
    fixture={}
    for task in FEATURES:
        results={};preds=[];fixture[task]=[]
        for label,path,splits,man in [("validation",BASE,{"validation"},base_man),("test",BASE,{"test"},base_man),("audit",AUDIT,{"audit"},audit_man)]:
            rs=rows(path,task,splits);verify(rs,man,TARGETS[task])
            result,pr,ex=eval_set(task,rs,art[task]);results[label]=result;preds+=pr;fixture[task]+=ex
            print(task,label,"eligible",result["eligible"],"MAE",{k:round(v["mae"],3) for k,v in result["metrics"].items()},"CI",result["paired_run_bootstrap_95ci_delta_mae"],flush=True)
        v,a=results["validation"],results["audit"]
        event=a["group_metrics"]["domain"]["event"];eb=min(v["mae"] for k,v in event.items() if k!="selected_model")
        checks={"validation_5pct":v["relative_mae_improvement"]>=.05,"audit_5pct":a["relative_mae_improvement"]>=.05,"audit_ci_positive":a["paired_run_bootstrap_95ci_delta_mae"][0]>0,"event_domain_no_material_regression":event["selected_model"]["mae"]<=1.10*eb}
        summary["tasks"][task]={"selected":art[task]["name"],"research_gate_passed":all(checks.values()),"criteria":checks,"results":results}
        with (OUT/(task+"_predictions.csv")).open("w",encoding="utf-8",newline="") as f:
            writer=csv.DictWriter(f,fieldnames=list(preds[0]));writer.writeheader();writer.writerows(preds)
    dump(OUT/"evaluation.json",summary);dump(OUT/"parity.json",fixture)
    compact={"dataset_kind":"SIMULATED","audit_runs":summary["audit_runs"],"audit_joins":summary["audit_joins"],"tasks":{}}
    for task,val in summary["tasks"].items():
        a=val["results"]["audit"];compact["tasks"][task]={"selected":val["selected"],"research_gate_passed":val["research_gate_passed"],"strongest_baseline":a["strongest_baseline"],"model_mae":a["metrics"]["selected_model"]["mae"],"baseline_mae":a["metrics"][a["strongest_baseline"]]["mae"],"n":a["eligible"],"coverage":a["coverage"],"relative_mae_improvement":a["relative_mae_improvement"]}
    dump(OUT/"summary.json",compact)
    print("Research gates:",{k:v["research_gate_passed"] for k,v in summary["tasks"].items()},flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("stage",choices=["select","evaluate"]);a=p.parse_args()
    if a.stage=="select":selection()
    else:evaluate()
