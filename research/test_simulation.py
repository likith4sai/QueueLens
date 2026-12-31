"""Focused deterministic and queue-theory checks for the synthetic simulator."""
import statistics
from simulate import QueueSim, PROFILES, REGIMES, EPOCH, HOUR, MIN, plan_runs

def sample(seed):
    return QueueSim("determinism", PROFILES["bank"], REGIMES["surge"], seed, EPOCH).simulate()

assert sample(123)==sample(123)
assert sample(123)!=sample(124)
runs=plan_runs()
assert len({r["seed"] for r in runs})==len(runs)==46
groups={s:{(r["domain"],r["regime"]) for r in runs if r["split"]==s} for s in ("train","validation","test")}
assert not(groups["train"]&groups["validation"] or groups["train"]&groups["test"] or groups["validation"]&groups["test"])
assert all(r["split"]=="test" for r in runs if r["domain"]=="event")
# M/M/1: lambda=7.2/hr, mu=12/hr, rho=.6 and expected Wq=7.5 minutes.
# Four independent 500-hour runs; discard first 50 and last 10 hours.
waits=[]
for seed in (11,22,33,44):
    q=QueueSim("mm1",{"services":[("Test",5,30,1)],"rate":7.2}, {"multipliers":[1]},seed,EPOCH,hours=500,analytic=True)
    q.simulate()
    cohort=[(t["started"]-t["joined"])/MIN for t in q.tickets.values() if 50*HOUR<=t["joined"]<490*HOUR]
    waits.extend(cohort)
observed=statistics.mean(waits)
expected=7.5
print(f"M/M/1: {len(waits)} starts, empirical mean wait {observed:.4f} min, theoretical {expected:.4f} min, relative error {abs(observed/expected-1):.2%}; tolerance 20%")
assert abs(observed/expected-1)<=.20
print("Determinism, split separation and analytical check passed.")
