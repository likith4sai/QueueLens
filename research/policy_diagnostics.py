"""Post-lock diagnostic: simulate range-guard policy, no model retuning.
This only uses saved predictions and does not affect the registered gate.
"""
import csv,json
from pathlib import Path
from baselines import metrics
root=Path(__file__).resolve().parent.parent/"data/ml-v1"
out={}
for task,baseline in (("eta","queue_depth"),("demand","rolling4")):
    with (root/(task+"_predictions.csv")).open(encoding="utf-8") as f:rows=list(csv.DictReader(f))
    out[task]={}
    for split in ("validation","test","audit"):
        rs=[r for r in rows if r["split"]==split];supported=[r for r in rs if r["in_training_feature_range"]=="True"]
        def pairs(rs,field):return [(float(r[field]),float(r["y"])) for r in rs]
        out[task][split]={"range_supported":len(supported),"eligible":len(rs),"range_coverage":len(supported)/len(rs),
           "in_range_model":metrics(pairs(supported,"selected_model")),"in_range_baseline":metrics(pairs(supported,baseline)),
           "guarded_model_else_baseline":metrics([(float(r["selected_model"] if r["in_training_feature_range"]=="True" else r[baseline]),float(r["y"])) for r in rs]),
           "baseline_on_all_eligible":metrics(pairs(rs,baseline))}
(root/"policy_diagnostics.json").write_text(json.dumps(out,indent=2)+"\n",encoding="utf-8")
for task,r in out.items():print(task,"audit policy diagnostic",r["audit"])

