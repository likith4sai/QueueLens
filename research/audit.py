"""Fresh synthetic audit, generated only after the selection lock exists."""
import argparse, datetime as dt, json
from pathlib import Path
from simulate import QueueSim, PROFILES, REGIMES, EPOCH, stamp
def generate(out,lock):
    lock=json.loads(Path(lock).read_text(encoding="utf-8"))
    assert lock["selection_rule"]=="minimum validation MAE, fixed candidate order"
    out=Path(out);raw=out/"snapshots";raw.mkdir(parents=True,exist_ok=True)
    manifest=[]
    for i,domain in enumerate(PROFILES):
        for j,regime in enumerate(("normal","variable","surge")):
            for rep in range(2):
                seed=30370000+(i*6+j*2+rep+1)*104729
                base=EPOCH+dt.timedelta(days=120+i*8+j*2+rep)
                rid=f"audit-{domain}-{regime}-{rep+1:02}"
                rate_factor=(.85,1.15)[rep];cv_factor=(.9,1.15)[rep]
                profile={**PROFILES[domain],"rate":PROFILES[domain]["rate"]*rate_factor}
                settings={**REGIMES[regime],"cv":REGIMES[regime]["cv"]*cv_factor}
                r={"run_id":rid,"split":"audit","domain":domain,"regime":regime,"replicate":rep+1,"seed":seed,"start_utc":stamp(base,0),"rate_factor":rate_factor,"cv_factor":cv_factor}
                snap=QueueSim(rid,profile,settings,seed,base).simulate();snap["simulation"].update(r)
                path=raw/(rid+".json");path.write_text(json.dumps(snap,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
                manifest.append({**r,**snap["simulation"],"snapshot":str(path.relative_to(out)).replace("\\","/"),"event_count":snap["until"],"as_of":snap["as_of"]})
    (out/"manifest.json").write_text(json.dumps({"dataset_kind":"SIMULATED","dataset_version":"queuelens-audit-v1","engine":"python-heapq-des","profiles":PROFILES,"regimes":REGIMES,"selection_artifact_sha256":lock["artifact_sha256"],"runs":manifest},indent=2)+"\n",encoding="utf-8")
    print(f"Fresh audit: {len(manifest)} runs, {sum(x['joined'] for x in manifest)} joins, {sum(x['event_count'] for x in manifest)} events")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--out",default="data/audit-v1");p.add_argument("--lock",default="data/ml-v1/selection.json");a=p.parse_args();generate(a.out,a.lock)
