"""Train a private challenger. No public release path or automatic promotion."""

from policy import *
from mlx.utils import tree_flatten, tree_unflatten
from pathlib import Path

out = Path(sys.argv[1])
os.umask(0o077)
out.mkdir(parents=True, exist_ok=True)
data = json.load(sys.stdin)
examples = data["records"]
parent = data["parent"]
if parent and (len(parent) != 64 or any(c not in "0123456789abcdef" for c in parent)):
    raise ValueError("Invalid parent")

stop = out / "pause"


def pause():
    if stop.exists():
        print(json.dumps({"paused": True}))
        sys.exit(0)


pause()
assert len({role(i["input"]) for i in examples}) == 1
assert 4 <= len(examples) <= 12


def encode(item):
    h, z = features(item["input"], item["vote"])
    return [h.tolist(), z.tolist(), item["target"]]


rows = list(map(encode, examples))
memory = {"training": [], "probes": [], "arms": [[0, 0], [0, 0]]}
if parent:
    ancestor = out.parent / parent
    memory = json.loads((ancestor / "replay.json").read_text())
# Only training items enter replay. Old probes remain evaluation-only.
practice = rows[:-1] + memory["training"][-12:]
probes = memory["probes"][-23:] + [rows[-1]]
n = len(practice)
h, z, y = zip(*(practice + probes))
h, z = mx.array(h), mx.array(z)
y = list(y)
assert all(k in (0, 1, 2) for k in y)
# Replay must never mix examples, training settings or processor versions.
identity = hashlib.sha256(
    json.dumps(
        [
            SPEC["sha256"],
            sha(Path(__file__)),
            sha(Path(__file__).with_name("policy.py")),
            data,
        ],
        sort_keys=True,
    ).encode()
).hexdigest()
stamp = out / "inputs.sha256"
if stamp.exists() and stamp.read_text() != identity:
    raise ValueError("Interrupted window changed")
stamp.write_text(identity)
seed = 73
w, stats = (
    restore(ancestor / "candidate.safetensors") if parent else init(h[:n], 4, seed)
)


def correct(weights):
    return probabilities(weights, stats, h[n:], z[n:]).argmax(1) == np.asarray(y[n:])


baseline = correct(w)
arms = data.get("arms") or memory["arms"]
memory["arms"] = arms
# UCB over two fixed schedules. Only independently checked rewards are credited.
trials = sum(k for k, _ in arms)
scores = [
    (reward / count + math.sqrt(2 * math.log(1 + trials) / count)) if count else 100
    for count, reward in arms
]
arm = int(np.argmax(scores))
wrong = probabilities(w, stats, h[:n], z[:n]).argmax(1) != np.asarray(y[:n])
indices = list(range(n)) + ([i for i, v in enumerate(wrong) if v] if arm else [])
batch = mx.array(indices)
state = out / "state.safetensors"
opt = optim.Adam(learning_rate=0.006)
step = 0
if state.exists():
    old = mx.load(str(state))
    if not all(mx.isfinite(v).all().item() for v in old.values()):
        raise ValueError("Invalid checkpoint")
    step = int(old["epoch"].item())
    if not 0 <= step <= 6:
        raise ValueError("Bad checkpoint step")
    w = {k: old[k] for k in ("a", "b")}
    opt.state = tree_unflatten(
        [(k[4:], v) for k, v in old.items() if k.startswith("opt.")]
    )
for i in range(step, 6):
    pause()
    w, trace = train(
        w,
        stats,
        h[batch],
        z[batch],
        [y[j] for j in indices],
        seed + i,
        "sft" if i < 2 and not arm else "rl",
        epochs=1,
        optimizer=opt,
        group=16 if arm else 12,
    )
    # Deterministic per-step seeds and atomic checkpoints make a retry idempotent.
    (out / f"action-{i}.json").write_text(json.dumps(trace, allow_nan=False))
    tmp = out / "step.safetensors"
    mx.save_safetensors(
        str(tmp),
        {
            **w,
            "epoch": mx.array(i + 1),
            **{"opt." + k: v for k, v in tree_flatten(opt.state)},
        },
    )
    tmp.replace(state)
    if os.getenv("OE_TEST_STOP_AFTER") == str(i + 1):
        stop.touch()
pause()
v = save(out / "candidate.safetensors", w, stats)
outcome = correct(w)
gain = int(outcome.sum() - baseline.sum())
accepted = bool((~baseline | outcome).all())
arms[arm][0] += 1
arms[arm][1] += gain / len(probes)
# The controller records failed arms, while the next trainer inherits only
# non-regressing parameters. No production selection uses these probes.
memory.update(training=practice[:12], probes=probes)
tmp = out / "replay.tmp"
tmp.write_text(json.dumps(memory, allow_nan=False))
tmp.replace(out / "replay.json")
print(
    json.dumps(
        dict(
            base=SPEC["sha256"],
            role=role(examples[0]["input"]),
            weights=v,
            examples=n,
            steps=6,
            parent=parent,
            acceptedForReplay=accepted,
            replay=sha(out / "replay.json"),
            heldOut=int(outcome[-1]),
            prior=int(baseline[-1]),
            retained=int(outcome.sum()),
            probes=len(probes),
            gain=gain,
            predicted=(arms[arm][1] - gain / len(probes)) / (arms[arm][0] - 1)
            if arms[arm][0] > 1
            else None,
            choices=scores,
            errorsReplayed=len(indices) - n,
            arms=arms,
            controller=["demonstrate then reinforce", "replay errors and reinforce"][
                arm
            ],
            peak=mx.get_peak_memory(),
            reason="Independent release review required",
        )
    )
)
