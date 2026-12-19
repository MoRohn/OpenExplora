"""Assemble a research kit exclusively from the benchmark's original generated fixtures."""

from pathlib import Path
import json, sys, shutil, hashlib
from bridge import sha, SPEC
from policy import ACTION, PROMPT
from fixtures import chart

source = Path(sys.argv[1])
kit = Path(sys.argv[2])
kit.mkdir(parents=True, exist_ok=True)
here = Path(__file__).resolve().parent
config = json.loads((here / "contract.json").read_text())
report = json.loads((source / "report.json").read_text())
measure = json.loads((source / "measurement.json").read_text())
if (
    report["recipe"] != sha(here / "contract.json")
    or report["baseSHA256"] != SPEC["sha256"]
    or measure["baseSHA256"] != SPEC["sha256"]
):
    raise ValueError("Wrong base or experiment contract")
if report["prompt"] != hashlib.sha256(PROMPT.encode()).hexdigest():
    raise ValueError("Wrong prompt")
manifest = dict(
    version=config["version"],
    base=SPEC["name"],
    revision=SPEC["revision"],
    baseSHA256=SPEC["sha256"],
    policy=sha(here / "policy.py"),
    recipe=report["recipe"],
    license="Apache-2.0",
    training="Original synthetic data only",
    publication="Research. No automatic promotion.",
    plot=dict(adapter=report["adapter"], selection=report["selection"]),
    measurement=dict(
        adapter=measure["adapter"], mode=measure["mode"], seed=measure["seed"]
    ),
)
for name, file in [
    ("plot", "adapter.safetensors"),
    ("measurement", "measurement.safetensors"),
]:
    if sha(source / file) != manifest[name]["adapter"]:
        raise ValueError("Unexpected weights")
    shutil.copyfile(source / file, kit / (name + ".safetensors"))
for name in ["observations.jsonl", "measurement.json"]:
    shutil.copyfile(source / name, kit / name)
    manifest[name] = sha(kit / name)
(kit / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
