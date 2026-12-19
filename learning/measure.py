"""Original paired readings. No access to an Exploration archive."""

from policy import *
from pathlib import Path


def run(session, out):
    rng = np.random.default_rng(701)
    stream = []
    for i in range(27):
        a = int(rng.integers(-4000, 4000))
        b = a + [1, -1, 0][i % 3] * int(rng.integers(1, 800))
        if i >= 18:
            a, b = b, a
        values = [a / 100, b / 100]
        if session:
            vote, usage = proposal(session, {"values": values})
        else:
            row = json.loads(
                (Path(__file__).parent / "open/measurement.json").read_text()
            )["cases"][i]
            assert row["values"] == values
            vote, usage = row["first"], {"outputTokens": row["tokens"]}
        h, z = features({"values": values}, vote)
        stream.append(
            (h, z, 2 if a == b else int(b > a), vote, values, usage["outputTokens"])
        )
        print("reading", i, vote, flush=True)
    h = mx.stack([x[0] for x in stream])
    z = mx.stack([x[1] for x in stream])
    labels = [x[2] for x in stream]
    info = []
    for method in ["sft", "rl", "combined"]:
        w, s = init(h[:18], 4, 73)
        for i in range(12):
            stage = "sft" if method == "sft" or method == "combined" and i < 4 else "rl"
            w, trace = train(w, s, h[:18], z[:18], labels[:18], 73 + i, stage, epochs=1)
        actions = probabilities(w, s, h[18:], z[18:]).argmax(1)
        info.append(
            dict(
                mode=method,
                correct=int((actions == labels[18:]).sum()),
                actions="".join(ACTION[x] for x in actions),
            )
        )
    adapter = save(out / "measurement.safetensors", w, s)
    return dict(
        adapter=adapter,
        baseSHA256=SPEC["sha256"],
        seed=73,
        mode="combined",
        trials=info,
        training=18,
        cases=[
            dict(values=v, target=ACTION[y], first=first, tokens=t)
            for _, _, y, first, v, t in stream
        ],
    )


if __name__ == "__main__":
    session = None if "--replay" in sys.argv else Session(Path(sys.argv[1]))
    try:
        out = Path(sys.argv[2])
        out.mkdir(exist_ok=True, parents=True)
        (out / "measurement.json").write_text(
            json.dumps(run(session, out), indent=2) + "\n"
        )
    finally:
        if session:
            session.close()
