"""Exercise the actual pinned in-process serving interface on a synthetic prompt."""
import json, sys, os, inspect, time, importlib.metadata
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "learning"))
from bridge import SPEC, Session
from muse_inference import glimmer
from muse_inference.config import load_settings
root = Path(os.environ["OE_MUSE_HOME"]) / SPEC["revision"]
settings = load_settings(dict(model=str(root/SPEC["file"]),context=SPEC["context"],concurrency=1,prefix_cache_entries=0,dflash=True))
print(json.dumps(dict(version=importlib.metadata.version("muse-inference"),settings={k:str(getattr(settings,k,None)) for k in ["context","concurrency","prefix_cache_entries","tokenizer"]},factory=str(inspect.signature(glimmer.build_app)))))
s=Session(root)
try:
    print([r.path for r in s.app.routes])
    body=dict(model="glimmer_1_5",messages=[dict(role="user",content="Return the single letter A.")],max_tokens=200,temperature=0,reasoning_effort="low")
    for extra in [{},{"logprobs":True,"top_logprobs":3},{"past_key_values":[],"use_cache":True}]:
        t=time.monotonic()
        r=s.loop.run(s.client.post("/v1/chat/completions",json={**body,**extra}))
        x=r.json()
        print(json.dumps(dict(fields=list(extra),status=r.status_code,ms=round(1000*(time.monotonic()-t)),usage=x.get("usage"),error=x.get("error"),cache="past_key_values" in x,logits=bool(x.get("choices",[{}])[0].get("logprobs")),autograd=hasattr(s.app,"parameters"))),flush=True)
finally:s.close()
