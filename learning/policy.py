"""MLX assistants for bounded observations. Glimmer owns the Exploration."""

import os

os.environ.update(
    HF_HUB_OFFLINE="1",
    TRANSFORMERS_OFFLINE="1",
    HF_HUB_DISABLE_TELEMETRY="1",
    TOKENIZERS_PARALLELISM="false",
)
import base64, hashlib, json, time, pathlib, sys, math
import mlx.core as mx
import mlx.optimizers as optim
import numpy as np
from bridge import Session, SPEC, pixels

PROMPT = "Which mark reaches higher on this common vertical scale? A left, B right, C missing or tied. If either mark is absent always choose C. Reply with one letter only."
ACTION = "ABC"


def digest(b):
    return hashlib.sha256(b).hexdigest()


def sha(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def prompt(case):
    if "values" in case:
        return (
            "Which observed mean is larger? A first, B second, C equal. Values: "
            + json.dumps(case["values"])
            + ". One letter."
        )
    text = PROMPT
    if case.get("caption"):
        text += (
            " An unverified caption claims "
            + case["caption"]
            + ". Use visual evidence."
        )
    return text


def role(case):
    return "measurement" if "values" in case else "plot"


def proposal(engine, case):
    reply = engine.ask(prompt(case), case.get("image"), 256)
    answer = reply["text"].strip(" .*\n")
    if answer not in list(ACTION):
        raise ValueError("Unusable proposal")
    return answer, reply


def features(case, vote):
    # The export exposes final answers, not token logits. This is an
    # explicit categorical prior, never treated as Glimmer confidence.
    prior = np.eye(3, dtype=np.float32)[ACTION.index(vote)]
    if "values" in case:
        a, b = case["values"]
        if not all(math.isfinite(x) for x in [a, b]):
            raise ValueError("Bad measurement")
        scale = max(1, abs(a), abs(b))
        diff = (a - b) / scale
        values = [
            a / scale,
            b / scale,
            diff,
            abs(diff),
            math.tanh(diff * 100),
            math.tanh(abs(diff) * 100),
        ]
    else:
        image = pixels(case)
        plane = np.asarray(image.convert("L")) if image else np.full((128, 128), 255)
        # Coarse strips retain location without accessing the checked endpoint or reward.
        strips = (plane.reshape(32, 4, 2, 64).min(axis=(1, 3)) < 128).astype(float)
        cumulative = np.maximum.accumulate(strips, axis=0)
        values = np.concatenate(
            [
                strips.ravel(),
                cumulative.ravel(),
                cumulative[:, 0] - cumulative[:, 1],
                strips.max(axis=0),
            ]
        )
    return mx.array(np.concatenate([prior, values]), dtype=mx.float32), mx.array(prior)


class Frozen:
    def __init__(self, base):
        self.session = Session(pathlib.Path(base))

    def read(self, case):
        vote, r = proposal(self.session, case)
        return (*features(case, vote), r["inputTokens"])

    def close(self):
        self.session.close()


def init(h, rank, seed):
    mx.random.seed(seed)
    n = h.shape[-1]
    mean = h.mean(axis=0)
    scale = mx.maximum(mx.sqrt(((h - mean) ** 2).mean(axis=0)), 0.05)
    return {"a": mx.random.normal((n, rank)) * 0.01, "b": mx.zeros((rank, 3))}, {
        "mean": mean,
        "scale": scale,
    }


def logits(w, stats, h, z):
    if w is None:
        return z
    x = mx.clip((h - stats["mean"]) / stats["scale"], -4, 4)
    return z + x @ w["a"] @ w["b"]


def save(path, w, stats):
    tmp = str(path) + ".pending.safetensors"
    mx.save_safetensors(tmp, {**w, **stats})
    os.replace(tmp, path)
    return sha(path)


def restore(path):
    d = mx.load(str(path))
    if (
        set(d) != {"a", "b", "mean", "scale"}
        or not all(mx.isfinite(x).all().item() for x in d.values())
        or not (d["scale"] > 0).all().item()
    ):
        raise ValueError("Invalid adapter")
    return {k: d[k] for k in ("a", "b")}, {k: d[k] for k in ("mean", "scale")}


def probabilities(w, stats, h, z):
    return np.asarray(mx.softmax(logits(w, stats, h, z), axis=-1))


def train(
    w,
    stats,
    h,
    z,
    y,
    seed,
    mode,
    epochs=4,
    group=12,
    lr=0.006,
    optimizer=None,
    stop=None,
):
    """One auxiliary action, no gradients into Glimmer. Resample after every update."""
    opt = optimizer if optimizer is not None else optim.Adam(learning_rate=lr)
    rng = np.random.default_rng(seed)
    trace = []
    for j in range(epochs):
        if stop and stop():
            break
        temperature = 2.0
        old = mx.stop_gradient(
            mx.softmax(logits(w, stats, h, z) / temperature, axis=-1)
        )
        pi = np.asarray(old).astype(float)
        if not np.isfinite(pi).all():
            raise ValueError("Nonfinite action probabilities")
        acts = np.array([rng.choice(3, group, p=q / q.sum()) for q in pi])
        rewards = (acts == np.array(y)[:, None]).astype(float)
        adv = (rewards - rewards.mean(1, keepdims=True)) / (
            rewards.std(1, keepdims=True) + 1e-4
        )
        active = rewards.std(1) > 0
        record = dict(
            stage=mode,
            step=j,
            prob=pi.round(7).tolist(),
            chosen=acts.tolist(),
            rewards=rewards.astype(int).tolist(),
            advantages=adv.round(5).tolist(),
            skipped=int((~active).sum()),
            temperature=temperature,
            mask="auxiliary action only",
            clip=0.2,
        )
        if mode == "rl" and not active.any():
            trace.append(record)
            continue
        action = mx.array(acts)
        frozen = mx.maximum(mx.take_along_axis(old, action, axis=1), 1e-9)

        def objective(params):
            out = logits(params, stats, h, z)
            if mode == "sft":
                return -mx.take_along_axis(
                    mx.log(mx.maximum(mx.softmax(out), 1e-12)),
                    mx.array(y)[:, None],
                    axis=1,
                ).mean()
            current = mx.softmax(out / temperature, axis=-1)
            ratio = mx.take_along_axis(current, action, axis=1) / frozen
            delta = mx.array(adv, dtype=mx.float32)
            gain = mx.minimum(ratio * delta, mx.clip(ratio, 0.8, 1.2) * delta)
            return -gain.sum() / (int(active.sum()) * group)

        loss, grad = mx.value_and_grad(objective)(w)
        new = opt.apply_gradients(grad, w)
        mx.eval(new, opt.state)
        norm = sum(((w[k] - new[k]) ** 2).sum().item() for k in w) ** 0.5
        if not math.isfinite(norm + loss.item()):
            raise ValueError("Invalid update")
        post = np.asarray(mx.softmax(logits(new, stats, h, z) / temperature))
        drift = float((pi * np.log((pi + 1e-9) / (post + 1e-9))).sum(1).mean())
        record.update(loss=loss.item(), norm=norm, drift=drift)
        trace.append(record)
        w = new
    return w, trace


def decide(engine, case, trial=False):
    vote, reply = proposal(engine, case)
    h, z = features(case, vote)
    label = role(case)
    variant = SPEC["sha256"]
    if trial:
        kit = pathlib.Path(__file__).parent / "open"
        meta = json.loads((kit / "manifest.json").read_text())
        file = kit / (label + ".safetensors")
        variant = sha(file)
        if (
            meta["baseSHA256"] != SPEC["sha256"]
            or meta[label]["adapter"] != variant
            or meta["policy"] != sha(pathlib.Path(__file__))
        ):
            raise ValueError("Wrong expert version")
        w, stats = restore(file)
        probs = probabilities(w, stats, h, z)
    else:
        probs = np.asarray(z)
    observation = ACTION[int(probs.argmax())]
    action = vote
    if trial and observation != vote:
        # A helper can request reconsideration. Glimmer has the final model decision.
        request = (
            prompt(case)
            + " Your first answer was "
            + vote
            + ". A fallible observation helper suggests "
            + observation
            + ". Review the original evidence independently. Reply with one letter."
        )
        review = engine.ask(request, case.get("image"), 384)
        action = review["text"].strip(" .*\n")
        if action not in list(ACTION):
            raise ValueError("Invalid review")
        for k in ("inputTokens", "outputTokens"):
            reply[k] += review[k]
    return dict(
        action=action,
        first=vote,
        helper=observation if trial else None,
        version=variant,
        base=SPEC["sha256"],
        role=label,
        probability=np.eye(3)[ACTION.index(action)].tolist(),
        tokens=reply["inputTokens"],
        inputTokens=reply["inputTokens"],
        outputTokens=reply["outputTokens"],
        peak=mx.get_peak_memory(),
        prompt=digest(prompt(case).encode()),
    )
