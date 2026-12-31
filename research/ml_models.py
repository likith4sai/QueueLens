"""Small NumPy-only supervised models: standardized ridge and shallow CART boosting.
No hidden split metadata enters feature matrices. Inference exported to plain JSON.
"""
import numpy as np
ETA_FEATURES=["waiting_total","waiting_service","compatible_open","compatible_idle","compatible_busy","configured_service_minutes","arrivals_service_prev_15m","completions_service_prev_15m","baseline_wait_minutes","compatible_remaining_work_minutes","workload_wait_minutes"]
DEMAND_FEATURES=["lag1_arrivals","rolling4_arrivals"]
FEATURES={"eta":ETA_FEATURES,"demand":DEMAND_FEATURES}
TARGETS={"eta":"wait_seconds","demand":"arrivals"}
CANDIDATES=["ridge","log_ridge","boost_d2","boost_d3"]

def features(row,task):
    try:
        values=[float(row[k]) for k in FEATURES[task]]
    except (KeyError,ValueError,TypeError):return None
    if not all(np.isfinite(values)) or min(values)<0:return None
    if task=="eta" and (float(row["compatible_open"])<1 or float(row["configured_service_minutes"])<1):return None
    return values

def ridge(X,y,log=False):
    mean=X.mean(axis=0);scale=X.std(axis=0);scale=np.where(scale<1e-9,1,scale)
    z=(X-mean)/scale;target=np.log1p(y) if log else y
    intercept=target.mean();coef=np.linalg.solve(z.T@z+10*np.eye(z.shape[1]),z.T@(target-intercept))
    return {"kind":"ridge","log_target":log,"mean":mean.tolist(),"scale":scale.tolist(),"intercept":float(intercept),"coef":coef.tolist()}

def tree(X,y,idx,depth,leaf=20):
    value=float(y[idx].mean());node={"value":value}
    if not depth or len(idx)<2*leaf:return node
    best=None;best_loss=float("inf");total=float(y[idx].sum())
    total_sq=float(np.square(y[idx]).sum());parent_loss=total_sq-total*total/len(idx)
    for feature in range(X.shape[1]):
        col=X[idx,feature]
        order=np.argsort(col,kind="stable");sorted_col=col[order];ys=y[idx[order]];c=np.cumsum(ys)
        # Quantile-index limits, and only splits between distinct values.
        boundaries=np.flatnonzero(sorted_col[:-1]<sorted_col[1:])+1
        boundaries=boundaries[(boundaries>=leaf)&(boundaries<=len(idx)-leaf)]
        if len(boundaries)>16:boundaries=boundaries[np.linspace(0,len(boundaries)-1,16,dtype=int)]
        for k in boundaries:
            s=float(c[k-1]);loss=total_sq-s*s/k-(total-s)**2/(len(idx)-k)
            if loss<best_loss-1e-9:
                best_loss=loss;best=(feature,float(sorted_col[k-1]+(sorted_col[k]-sorted_col[k-1])/2))
    if best is None or parent_loss-best_loss<=1e-8:return node
    f,t=best;mask=X[idx,f]<=t
    return {"feature":f,"threshold":t,"left":tree(X,y,idx[mask],depth-1,leaf),"right":tree(X,y,idx[~mask],depth-1,leaf)}

def tree_predict(node,X):
    result=np.empty(len(X))
    def go(n,idx):
        if not len(idx):return
        if "value" in n:result[idx]=n["value"];return
        mask=X[idx,n["feature"]]<=n["threshold"];go(n["left"],idx[mask]);go(n["right"],idx[~mask])
    go(node,np.arange(len(X)));return result

def boost(X,y,depth,n):
    base=float(y.mean());pred=np.full(len(y),base);trees=[]
    for _ in range(n):
        tr=tree(X,y-pred,np.arange(len(y)),depth);trees.append(tr);pred+=.06*tree_predict(tr,X)
    return {"kind":"boost","intercept":base,"rate":.06,"trees":trees}

def fit(name,X,y):
    if name in ("ridge","log_ridge"):return ridge(X,y,name=="log_ridge")
    return boost(X,y,2 if name=="boost_d2" else 3,80 if name=="boost_d2" else 100)

def predict(model,X):
    X=np.asarray(X,dtype=float)
    if model["kind"]=="ridge":
        pred=(X-np.array(model["mean"]))/np.array(model["scale"])@np.array(model["coef"])+model["intercept"]
        if model["log_target"]:pred=np.expm1(np.minimum(pred,20))
    else:
        pred=np.full(len(X),model["intercept"],dtype=float)
        for tr in model["trees"]:pred+=model["rate"]*tree_predict(tr,X)
    return np.maximum(0,pred)
