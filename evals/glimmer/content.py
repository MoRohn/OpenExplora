"""Check the signed app against its ZIP and the local source tree. No network."""

import sys, json, hashlib, zipfile, re
from pathlib import Path
from importlib import metadata

release = Path(sys.argv[1])
resources = release / "OpenExplora.app/Contents/Resources"
spec = json.loads(Path("learning/bases.json").read_text())
sha = lambda x: hashlib.sha256(x).hexdigest()
required = [
    "LICENSE",
    "NOTICE",
    "node-LICENSE",
    "learning/bases.json",
    "learning/bridge.py",
    "learning/install.py",
    "learning/requirements.lock",
    "web/provenance.js",
    "engine/requests.mjs", "engine/playbook.mjs",
    "engine/register.mjs", "engine/library.mjs", "engine/editions.mjs", "engine/learning.mjs",
    "engine/archive-search.mjs", "engine/queue.mjs", "engine/context.mjs", "engine/model.mjs", "engine/study.mjs","web/style.css",
    "engine/inquiry.mjs", "engine/inquiry-ledger.mjs", "engine/inquiry-policy.mjs", "engine/inquiry-switch.mjs", "engine/inquiry-v1.json",
    "web/plans.js", "web/story.js", "web/guide.js", "engine/record.mjs", "engine/challenges.mjs", "engine/observe.mjs",
    "engine/adaptation.mjs",
    "engine/ranking.mjs",
    "engine/research-policy.mjs",
    "learning/local-series.mjs",
    "learning/feedback.mjs",
    "engine/lessons.mjs",
    "engine/training.mjs",
    "server.mjs",
    "web/app.js",
    "web/story.css",
    "web/exhibit.js",
    "web/outputs.js",
    "engine/observation-claim.mjs",
]
required += [str(p) for p in sorted(Path("web/vendor").glob("*-LICENSE.txt"))]
assert len(required) >= 16
assert (
    sha(Path("LICENSE").read_bytes())
    == "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"
)
wheel = metadata.distribution("muse-inference")
assert wheel.version == spec["runtime"].split("==")[1]
files = [
    p
    for p in wheel.files
    if re.search(
        r"LICENSE$|THIRD_PARTY_NOTICES$|glimmer_1_5/(chat_template.jinja|tokenizer(_config)?.json)$",
        str(p),
    )
]
assert len(files) >= 6
report = {
    "model": spec,
    "wheelLicense": wheel.metadata["License-Expression"],
    "externalWheelFiles": {str(p): sha(p.locate().read_bytes()) for p in files},
    "bundled": {},
}
with zipfile.ZipFile(release / "OpenExplora-arm64.zip") as z:
    assert not any(x.startswith("__MACOSX/") or "/._" in x for x in z.namelist())
    paths = [
        p for p in z.namelist() if not p.startswith("__MACOSX/") and not p.endswith("/")
    ]
    blocked = [
        x
        for x in paths
        if re.search(
            r"(^|/)(env|\.data|private|muse_inference|tokenizers|\.git|__pycache__)/|\.(pte|ptn|gguf|sqlite|whl)$|/(pos_embed.bin|tokenizer.json|chat_template.jinja|ready)$",
            x,
        )
    ]
    assert not blocked, blocked
    for name in required:
        data = (resources / name).read_bytes()
        assert data == z.read("OpenExplora.app/Contents/Resources/" + name)
        if name != "node-LICENSE":
            assert data == Path(name).read_bytes()
        assert len(data) > 100
        report["bundled"][name] = sha(data)
    report["files"] = len(paths)
    report["excluded"] = blocked
    report["adapters"] = [
        x.split("/Resources/")[-1] for x in paths if x.endswith(".safetensors")
    ]
    assert sorted(report["adapters"]) == [
        "learning/open/measurement.safetensors",
        "learning/open/plot.safetensors",
    ]
    report["zipSHA256"] = sha((release / "OpenExplora-arm64.zip").read_bytes())
print(json.dumps(report, indent=2))
