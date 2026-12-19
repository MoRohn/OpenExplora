"""Apache-2.0. One frozen attention head over hashed span keys and source-ID values.
Only the compact prefix is trainable. No Glimmer tensors enter this process.
"""
import json,sys,time,math
import mlx.core as mx

def forward(query,k,v):
    # Single read position after an unordered, visible prefix. Identity projections.
    return mx.softmax(12 * (query @ k.T), axis=-1) @ v

def fit(d):
    start=time.monotonic()
    q=mx.array(d['queries'],mx.float32)
    full=mx.array(d['keys'],mx.float32)
    ids=mx.array(d['ids'],mx.int32)
    n=d['classes']
    if not (2<=n<=33 and 1<=len(ids)<=2048 and q.shape[1]==full.shape[1]==96 and len(q)<=512):
        raise ValueError('Unsupported layout')
    v=mx.eye(n)[ids]*7
    teacher=mx.stop_gradient(mx.softmax(forward(q,full,v),axis=-1))
    mx.eval(teacher)
    # Initialize from one prototype per source, then optimize BOTH key and value.
    k=full[mx.array(d['starts'])]
    vals=mx.eye(n)*4
    # Optional frozen, conflicting neighbor in the local composition study only.
    neighbor = d.get('distractor')
    if neighbor:
        adjacent_k = mx.array(neighbor['k'], mx.float32)
        adjacent_v = mx.array(neighbor['v'], mx.float32)

    def loss(k,v):
        if neighbor:
            k = mx.concatenate([k, adjacent_k])
            v = mx.concatenate([v, adjacent_v])
        y=forward(q,k,v)
        return -mx.mean(mx.sum(teacher*(y-mx.logsumexp(y,axis=-1,keepdims=True)),axis=-1))
    grad=mx.grad(loss,argnums=(0,1))
    initial=loss(k,vals).item()
    a,b=grad(k,vals)
    norms=[mx.linalg.norm(x).item() for x in (a,b)]
    if not all(math.isfinite(x) and x>0 for x in norms):
        raise ValueError('No gradient')
    for _ in range(96):
        a,b=grad(k,vals)
        k=k-0.15*a
        vals=vals-0.7*b
        mx.eval(k,vals)
    after=loss(k,vals).item()
    if not after<initial:raise ValueError('Distillation did not improve')
    return dict(k=k.tolist(),v=vals.tolist(),loss=[initial,after],norms=norms,steps=96,
        teacherRows=len(ids),conversations=len(q),bytes=k.nbytes+vals.nbytes,fullBytes=full.nbytes+v.nbytes,
        seconds=time.monotonic()-start,mlx=mx.__version__,device=str(mx.default_device()),
        validation=forward(mx.array(d['held'],mx.float32),k,vals).tolist())
if __name__=='__main__':
    payload=json.load(sys.stdin)
    if 'reload' in payload:
        artifact=payload['reload']
        result=forward(*[mx.array(x,mx.float32) for x in (payload['held'],artifact['k'],artifact['v'])]).tolist()
    else: result=fit(payload)
    print(json.dumps(result,allow_nan=False))
