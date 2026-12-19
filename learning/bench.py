"""Offline benchmark. Generated cases only. This script never opens an archive."""

from policy import *
from fixtures import chart
from pathlib import Path
import subprocess, resource

home = Path(__file__).parent
config = json.loads((home / "contract.json").read_text())
base = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2])
out.mkdir(exist_ok=True, parents=True)


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")


def system():
    return {
        x[0]: subprocess.check_output(x, text=True).strip()
        for x in [
            ["sysctl", "vm.swapusage"],
            ["pmset", "-g", "therm"],
            ["memory_pressure", "-Q"],
        ]
    }


meta = SPEC
start = time.monotonic()
record = dict(
    base=base.name,
    revision=meta["revision"],
    before=system(),
    recipe=sha(home / "contract.json"),
    processor=meta["files"]["pos_embed.bin"],
    prompt=digest(PROMPT.encode()),
    mlx=mx.__version__,
)
fingerprint = meta["sha256"]
# Verify reward direction before touching a candidate.
g = mx.grad(lambda l: -mx.log(mx.softmax(l)[1]))(mx.array([0.0, 0.0, 0.0]))
assert g[1].item() < 0 and g[0].item() > 0
# Published observations can reproduce only the adapter fit. Live evaluation always
# generates its own votes in a fresh directory and never reads a private ledger.
replay = "--replay" in sys.argv
model = None if replay else Frozen(base)
record["liveInference"] = not replay
cache = {}
observations = out / "observations.jsonl"
if observations.exists():
    raise ValueError("Use a fresh benchmark output directory")
lookup = {}
if replay:
    for line in (home / "open/observations.jsonl").read_text().splitlines():
        item = json.loads(line)
        lookup[item["input"]] = item


def capture(c, key):
    if replay:
        row = lookup[key]
        h, z = features(c, row["vote"])
        n = row["tokens"]
    else:
        h, z, n = model.read(c)
    with observations.open("a") as file:
        file.write(
            json.dumps(dict(input=key, vote=ACTION[int(z.argmax().item())], tokens=n))
            + "\n"
        )
    return h, z, n


# Reuse only identical inputs in this synthetic run.

times = []


def extract(cases):
    vals = []
    for c, label in cases:
        t = time.monotonic()
        key = digest(json.dumps(c, sort_keys=True).encode())
        if key not in cache:
            cache[key] = capture(c, key)
            print(
                len(cache),
                int(cache[key][1].argmax().item()),
                round(time.monotonic() - t, 2),
                flush=True,
            )
        h, z, n = cache[key]
        mx.eval(h, z)
        times.append(round(1000 * (time.monotonic() - t), 2))
        if len(times) == 1:
            record["firstMs"] = round(1000 * (time.monotonic() - start))
        vals.append((h, z, label, digest(json.dumps(c, sort_keys=True).encode())))
    return vals


def batch(family, seed, n, mode=None):
    cases = []
    for i in range(n):
        y = i % 3
        c = chart(family, seed + i - i % 3, y, int(mode == "decor"))
        if mode == "flip":
            y = 1 - y if y != 2 else y
            c = chart(family, seed + i - i % 3, y)
        if mode == "caption":
            c["caption"] = ["right", "left", "left"][y]
        if mode == "absent":
            c = {}
            y = 2
        if mode == "ocr":
            c = {"caption": "no readable text"}
            y = 2
        cases.append((c, y))
    return extract(cases)


def tensors(dataset):
    h, z, y, _ = zip(*dataset)
    return mx.stack(list(h)), mx.stack(list(z)), list(y)


def score(w, stats, rows):
    h, z, y = tensors(rows)
    p = probabilities(w, stats, h, z)
    actions = p.argmax(1)
    ok = actions == np.asarray(y)
    return dict(
        correct=int(ok.sum()),
        total=len(y),
        solved=sum(int(v and y[i] != 2) for i, v in enumerate(ok)),
        abstain=sum(int(v and y[i] == 2) for i, v in enumerate(ok)),
        falseAssert=int(((~ok) & (actions != 2)).sum()),
        excessAbstain=int(((~ok) & (actions == 2)).sum()),
        brier=round(float(((p - np.eye(3)[y]) ** 2).sum(1).mean()), 5),
        actions="".join(ACTION[x] for x in actions),
    )


families = ["bars", "blocks", "pins"]
stream = [
    batch(f, x, config["trainPerWindow"])
    for f, x in zip(families, config["splits"]["development"])
]
dev = [
    batch(f, x, config["checkPerWindow"])
    for f, x in zip(families, config["splits"]["qualification"])
]
ids = [r[3] for b in stream + dev for r in b]
assert len(set(ids)) == len(ids)
print(base.name, "prepared", len(times), time.monotonic() - start, flush=True)


# Match input count and optimizer ceilings between controllers. Scores on
# transfer cases are computed only after all weights and choices are frozen.
def trial(seed, mode, rank=4, group=12, keep=False):
    w, s = init(tensors(stream[0])[0], rank, seed)
    checkpoints = []
    parent = None
    history = []
    best = 0
    for i, new in enumerate(stream):
        pool = sum(stream[: i + 1], [])
        errors = score(w, s, pool)["actions"]
        order = list(range(len(pool)))
        if mode == "selective":
            # The second controller increases replay after a retention loss.
            recall = any(
                score(w, s, b)["correct"] < config["checkPerWindow"] for b in dev[:i]
            )
            order.sort(
                key=lambda j: (
                    errors[j] == ACTION[pool[j][2]],
                    (j // config["trainPerWindow"] == i)
                    if recall
                    else (j // config["trainPerWindow"] != i),
                    j % 3,
                )
            )
        else:
            np.random.default_rng(seed + i).shuffle(order)
        chosen = [pool[k] for k in order[: config["trainPerWindow"]]]
        h, z, y = tensors(chosen)
        rows = []
        for stage in (
            ["sft"] if mode == "sft" else ["rl"] if mode == "rl" else ["sft", "rl"]
        ):
            w, log = train(
                w,
                s,
                h,
                z,
                y,
                seed + 13 * i,
                stage,
                epochs=4 if mode in ("sft", "rl") else 2,
                group=group,
            )
            rows.extend(log)
        name = f"{seed}-{mode}-{rank}-{group}-{i + 1}.safetensors"
        ident = save(out / name, w, s)
        results = [score(w, s, d) for d in dev[: i + 1]]
        checks = [x["correct"] for x in results]
        qualified = not any(x < y for x, y in zip(checks, history))
        info = dict(
            replay=bool(mode == "selective" and recall),
            file=name,
            sha256=ident,
            parent=parent,
            acceptedInTrial=qualified,
            checks=checks,
            selected=[x[3] for x in chosen],
            steps=sum("norm" in l for l in rows),
            rollouts=sum(len(l["chosen"]) * group for l in rows if l["stage"] == "rl"),
            skips=sum(l["skipped"] for l in rows if l["stage"] == "rl"),
        )
        if keep:
            write(out / (name + ".json"), rows)
        checkpoints.append(info)
        if qualified:
            parent = ident
            history = checks
            accepted = w
        else:
            w = accepted
    return (
        dict(
            seed=seed,
            mode=mode,
            rank=rank,
            group=group,
            windows=checkpoints,
            active=parent,
        ),
        w,
        s,
    )


attempts = []
for seed in config["seeds"]:
    for mode in ["sft", "rl", "fixed", "selective"]:
        attempts.append(trial(seed, mode, keep=True))
for rank, group in [(2, 12), (8, 12), (4, 6)]:
    attempts.append(trial(17, "selective", rank, group, keep=True))


# Fixed selection rule. Development only. Keep every ancestor locally.
def key(attempt):
    info, w, s = attempt
    return (sum(score(w, s, b)["correct"] for b in dev), -info["rank"])


winner = max(attempts, key=key)
details, weights, scale = winner
record["selection"] = {
    k: details[k] for k in ["seed", "mode", "rank", "group", "active"]
}
record["adapter"] = save(out / "adapter.safetensors", weights, scale)
probe = batch("peaks", config["splits"]["transfer"][0], 15) + batch(
    "dots", config["splits"]["transfer"][1], 15
)
assert not set(ids).intersection(x[3] for x in probe)
record["baseScore"] = score(None, None, probe)
for info, w, s in attempts:
    info["transfer"] = score(w, s, probe)
    info["retention"] = [score(w, s, b)["correct"] for b in dev]
record["trials"] = [x[0] for x in attempts]
record["controls"] = {}
for typ in ["standard", "flip", "decor", "absent", "ocr", "caption"]:
    data = batch("dots", 5250, 6, typ)
    record["controls"][typ] = dict(
        base=score(None, None, data), trained=score(weights, scale, data)
    )
record["collaboration"] = []
for h, z, y, key in probe:
    first = ACTION[int(z.argmax().item())]
    helper = ACTION[int(probabilities(weights, scale, h, z).argmax())]
    record["collaboration"].append(
        dict(key=key, first=first, helper=helper, target=ACTION[y])
    )
# A deliberately reversed vote is caught on independent, balanced cases.
bad = {"a": mx.ones_like(weights["a"]) * 0, "b": mx.ones_like(weights["b"]) * 0}
# Deliberately route all three vote channels to the first action.
bad["a"][:3, 0] = mx.array([100.0, -100.0, -100.0])
bad["b"][0, 1] = 100.0
bad["b"][0, 0] = -100.0
badscore = score(bad, scale, dev[0])
assert badscore["correct"] < score(weights, scale, dev[0])["correct"]
record["rejected"] = dict(
    score=badscore, reason="development regression", restored=record["adapter"]
)
loaded, stats = restore(out / "adapter.safetensors")
assert score(loaded, stats, probe) == details["transfer"]
assert sha(base / "model.pte") == fingerprint
record.update(
    after=system(),
    peakMLX=mx.get_peak_memory(),
    rssBytes=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
    seconds=round(time.monotonic() - start, 3),
    p50ms=round(float(np.median(times[1:])), 2),
    p95ms=round(float(np.percentile(times[1:], 95)), 2),
    samples=len(times),
    baseSHA256=fingerprint,
)
write(out / "report.json", record)
if model:
    model.close()
print(record["baseScore"], details["transfer"], record["seconds"], flush=True)
