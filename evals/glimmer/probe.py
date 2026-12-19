"""Offline probe. Only generated, non-sensitive controls. Never print prompts or generation text."""

import os, sys, time, json, io, base64, logging, subprocess, statistics, re, signal
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "learning"))
from bridge import SPEC, verify
from PIL import Image, ImageDraw
import httpx, asyncio
from muse_inference import glimmer
from muse_inference.config import load_settings
from muse_inference.constants import TIMINGS_HEADER

logging.disable(logging.CRITICAL)
root = Path(os.environ["OE_MUSE_HOME"]) / SPEC["revision"]
out = Path(sys.argv[1])
profile = sys.argv[2]


def emit(**data):
    with out.open("a") as f:
        f.write(json.dumps(dict(profile=profile, **data), allow_nan=False) + "\n")


def stamp():
    return time.monotonic()


def ms(t):
    return round((stamp() - t) * 1000, 2)


cfg = {
    "short": dict(context=4096),
    "large": dict(context=32768),
    "packed-check": dict(kv_storage="q4_gs32_zpf16"),
    "packed": dict(kv_storage="q4_gs32_zpf16"),
    "nodraft": dict(dflash=False),
    "reuse": dict(prefix_cache_entries=2),
}
t = stamp()
verify(root)
check = ms(t)
settings = load_settings(
    dict(
        model=str(root / SPEC["file"]),
        concurrency=1,
        prefix_cache_entries=0,
        dflash=True,
        context=16384,
    )
    | cfg.get(profile, {})
)


def footprint():
    rows = [
        tuple(map(int, x.split()))
        for x in subprocess.check_output(
            ["ps", "-axo", "pid=,ppid=,rss="], text=True
        ).splitlines()
    ]
    own = {os.getpid()}
    for k in range(6):
        own.update(i for i, j, n in rows if j in own)
    return sum(n for i, j, n in rows if i in own)


def chart(n, shift=0, reverse=False, wide=False, mono=False):
    im = Image.new("RGB", (n, n), "white")
    d = ImageDraw.Draw(im)
    u = n / 128
    for j in range(2):
        x = 22 + 64 * j
        d.rectangle(
            (int(x * u), int((44 - j * shift) * u), int((x + 20) * u), int(115 * u)),
            fill=["#d30000", "#0000b0"][j ^ reverse],
        )
    if wide:
        d.text((5, 8), "Optical bench  |  A                  B", fill="black")
        d.line((5, 120 * u, 122 * u, 120 * u), fill="black")
    b = io.BytesIO()
    if mono:
        im = im.convert("L").convert("RGB")
    im.save(b, "PNG")
    return dict(
        type="image_url",
        image_url=dict(
            url="data:image/png;base64," + base64.b64encode(b.getvalue()).decode()
        ),
    )


async def run():
    t = stamp()
    app = glimmer.build_app(
        root / SPEC["file"], settings, api_dialect="openai", evict_idle_sessions=True
    )
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://localhost",
            trust_env=False,
        ) as client,
    ):
        emit(
            event="load",
            verifyMs=check,
            startMs=ms(t),
            rssKiB=footprint(),
            context=settings.context,
            dflash=settings.dflash,
            kv=settings.kv_storage,
            efforts=settings.reasoning_efforts,
        )

        async def ask(
            key,
            prompt='Reply only with {"ok":true}',
            img=None,
            expected=True,
            messages=None,
            **params,
        ):
            parts = prompt if not img else [img, dict(type="text", text=prompt)]
            body = (
                dict(
                    messages=messages or [dict(role="user", content=parts)],
                    model="glimmer_1_5",
                    temperature=0,
                    reasoning_effort="low",
                    max_tokens=256,
                )
                | params
            )
            start = stamp()
            try:
                r = await asyncio.wait_for(
                    client.post(
                        "/v1/chat/completions", json=body, headers={TIMINGS_HEADER: "1"}
                    ),
                    60,
                )
                row = dict(
                    event=key, ms=ms(start), http=r.status_code, rssKiB=footprint()
                )
                if r.status_code == 200:
                    if body.get("stream"):
                        packets = [
                            json.loads(s[6:])
                            for s in r.text.splitlines()
                            if s.startswith("data: {")
                        ]
                        chunks = [c for x in packets for c in x["choices"]]
                        final = "".join(c["delta"].get("content") or "" for c in chunks)
                        finish = chunks[-1]["finish_reason"]
                        usage = packets[-1].get("usage") or {}
                    else:
                        obj = r.json()
                        c = obj["choices"][0]
                        final = c["message"].get("content") or ""
                        finish = c["finish_reason"]
                        usage = obj["usage"]
                    valid = False
                    try:
                        valid = json.loads(final.strip()).get("ok") == expected
                    except Exception:
                        pass
                    row.update(
                        finish=finish,
                        valid=valid and finish == "stop",
                        usage=usage,
                        timing=json.loads(r.headers.get(TIMINGS_HEADER, "{}")),
                    )
                emit(**row)
            except Exception as err:
                emit(event=key, ms=ms(start), error=type(err).__name__)

        if profile in ("packed-check", "regular-check", "decisions"):
            # Inspect only children of this synthetic probe and retain flags, never paths.
            flags = {}
            for line in subprocess.check_output(
                ["ps", "-axo", "ppid=,command="], text=True
            ).splitlines():
                parent, _, cmd = line.strip().partition(" ")
                if parent == str(os.getpid()) and "muse_glimmer_batching_worker" in cmd:
                    flags = dict(
                        re.findall(
                            r"--(kv_storage|kv_quant_impl|dflash|backend|max_session_tokens|prefix_cache_entries)=([a-z0-9_]+)",
                            cmd,
                        )
                    )
            emit(event="worker", flags=flags)
            if profile.endswith("-check"):
                await ask(
                    "long",
                    "Reference. " * 1024 + 'Return only {"ok":true}.',
                    max_tokens=96,
                )
                return
            # Counterbalanced, different domains from the extraction benchmark.
            for name, objective, expected in [
                (
                    "objective",
                    "Minimize mean tardiness for orders of equal duration. A: Measure the maximum delay. B: Average each order’s positive delay over all orders.",
                    "B",
                ),
                (
                    "rival",
                    "A camera detected twice as many meteors after a hardware change. Which rival could mimic an increase? A: Increased detector sensitivity. B: A real meteor shower.",
                    "A",
                ),
                (
                    "test",
                    "Two lamps appear different in brightness, but we suspect the meters. Cheapest distinguishing test? A: Build two more lamps. B: Swap meters and measure again.",
                    "B",
                ),
                (
                    "edition",
                    "A scale register reports 6 g. Edition 2 replaces it with 3 g. A copy of the first sheet is newer than both. Governing value? A: 3 g. B: 6 g.",
                    "A",
                ),
                (
                    "gap",
                    "Two thermometers disagree by 4 degrees. Neither is calibrated. A: Prefer the warmer one. B: Seek a reference before deciding.",
                    "B",
                ),
            ]:
                for effort in (
                    ["low", "medium"] if expected == "B" else ["medium", "low"]
                ):
                    await ask(
                        name + "-" + effort,
                        objective
                        + " Reply in JSON with just ok set to the chosen letter.",
                        expected=expected,
                        reasoning_effort=effort,
                        max_tokens=640,
                    )
            for mono in [True, False]:
                for flip in (0, 1):
                    await ask(
                        ("gray" if mono else "rgb") + str(flip),
                        'Which bar is blue? Return just {"ok":"left" or "right"}.',
                        chart(128, 6, flip, mono=mono),
                        expected=["right", "left"][flip],
                    )
            for delta, answer in [(0, "tie"), (6, "right"), (-6, "left")]:
                await ask(
                    "shift" + str(delta),
                    'Two bars. Which top is higher? Reply only with JSON {"ok":"left" or "right" or "tie"}.',
                    chart(384, delta),
                    expected=answer,
                )
            return
        for i in range(3):
            await ask("fixed" + str(i))
        q = 'Two bars. Which top is higher? Reply only with JSON {"ok":"left" or "right" or "tie"}.'
        await ask("image", q, chart(128, 6), expected="right")
        prompt = "Choose the best first check of this proposed explanation. The count rose after a longer exposure. A: compare raw counts. B: compare rates over equal exposure. Return JSON with just ok set to the letter."
        await ask(
            "design", prompt, expected="B", max_tokens=640, reasoning_effort="medium"
        )
        if profile == "base":
            for effort in ["low", "high", "xhigh"]:
                await ask(
                    "design-" + effort,
                    prompt,
                    expected="B",
                    reasoning_effort=effort,
                    max_tokens=640,
                )
            await ask(
                "reference",
                prompt,
                expected="B",
                temperature=1.0,
                top_p=0.95,
                top_k=64,
                reasoning_effort="medium",
                max_tokens=640,
            )
            await ask(
                "roles",
                messages=[
                    dict(role="system", content="Always answer in JSON."),
                    dict(role="user", content='Return {"ok":true}.'),
                ],
            )
            await ask(
                "tool",
                messages=[
                    dict(role="user", content="Read the value."),
                    dict(
                        role="assistant",
                        tool_calls=[
                            dict(
                                id="t1",
                                type="function",
                                function=dict(name="read", arguments="{}"),
                            )
                        ],
                    ),
                    dict(role="tool", content='{"ok":true}', tool_call_id="t1"),
                    dict(role="user", content="Copy the result as JSON."),
                ],
            )
            await ask("schema", response_format=dict(type="json_object"))
            await ask("stream", stream=True, stream_options=dict(include_usage=True))
            await ask("truncated", max_tokens=1)
            for lab, image, exp in [
                ("equal", chart(128), "tie"),
                ("crop", chart(384, 6), "right"),
                ("full", chart(384, 6, wide=True), "right"),
            ]:
                await ask(lab, q, image, expected=exp)
            for rev in (0, 1):
                await ask(
                    "colour" + str(rev),
                    'Which bar is blue? Return just {"ok":"left" or "right"}.',
                    chart(384, 6, rev),
                    expected=["right", "left"][rev],
                )
        if profile == "reuse":
            for i in [1, 1, 2]:
                await ask(
                    "edition" + str(i),
                    "Notebook. " * 256
                    + " Revised reading now "
                    + str(i)
                    + ". Return JSON with ok set to the revised integer.",
                    expected=i,
                )


try:
    asyncio.run(run())
except Exception as exc:
    emit(event="startup-error", error=type(exc).__name__)
    raise
