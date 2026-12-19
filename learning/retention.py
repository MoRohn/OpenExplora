"""Replay a matched stream through the private worker, with the archive disconnected."""

import json, sys, subprocess, tempfile, time
from pathlib import Path
from fixtures import chart
from policy import *

root = Path(__file__).parent.resolve()
config = json.loads((root / "contract.json").read_text())
votes = {
    r["input"]: r["vote"]
    for r in map(
        json.loads, (root / "open/observations.jsonl").read_text().splitlines()
    )
}


def samples(family, seed, count):
    cases = []
    for i in range(count):
        label = i % 3
        item = chart(family, seed + i - i % 3, label)
        key = digest(json.dumps(item, sort_keys=True).encode())
        cases.append(dict(input=item, target=label, vote=votes[key]))
    return cases


def score(w, s, stream):
    return sum(
        int(
            probabilities(w, s, *features(item["input"], item["vote"])).argmax()
            == item["target"]
        )
        for item in stream
    )


def evaluate(folder, adaptive):
    parent = arms = None
    records = []
    start = time.monotonic()
    for i, (family, seed) in enumerate(
        zip(["bars", "blocks", "pins"], config["splits"]["development"])
    ):
        batch = samples(family, seed, 12)
        tag = digest(family.encode())
        data = dict(
            parent=parent, records=batch, arms=arms if adaptive else [[0, 0], [0, 0]]
        )
        result = json.loads(
            subprocess.check_output(
                [sys.executable, "-B", root / "private.py", folder / tag],
                text=True,
                input=json.dumps(data),
            )
        )
        if result["acceptedForReplay"]:
            parent = tag
        arms = result["arms"]
        records.append(dict(family=family, **result))
    w, s = (
        restore(folder / parent / "candidate.safetensors") if parent else (None, None)
    )
    scores = [
        score(w, s, samples(f, k, 15))
        for f, k in zip(["peaks", "dots"], config["splits"]["transfer"])
    ]
    return dict(
        adaptive=adaptive,
        windows=records,
        transfer=scores,
        seconds=round(time.monotonic() - start, 3),
    )


with tempfile.TemporaryDirectory() as tmp:
    rows = [evaluate(Path(tmp) / str(i), bool(i % 2)) for i in range(4)]
for i in range(2):
    assert [x["weights"] for x in rows[i]["windows"]] == [
        x["weights"] for x in rows[i + 2]["windows"]
    ]
Path(sys.argv[1]).write_text(json.dumps(rows, indent=2) + "\n")
