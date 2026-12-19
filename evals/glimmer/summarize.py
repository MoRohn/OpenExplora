"""Summarize the frozen pairs. Time includes failures and in-process checks."""

import json, math, statistics, sys, itertools
from pathlib import Path
from collections import Counter

source = Path(sys.argv[1])
cold, *rows = map(json.loads, source.read_text().splitlines())
assert len(rows) == 32
assert len({(r["round"], r["arm"], r["id"]) for r in rows}) == 32


def clean(x):
    return round(x, 3)


def summarize(rows):
    times = sorted(r["ms"] for r in rows)
    good = sum(r["correct"] for r in rows)
    defects = sum(bool(r.get("unsupported")) for r in rows)
    answers = [r for r in rows if r.get("cited") is not None]
    claims = [r for r in answers if not r.get("abstain")]
    rounds = [sum(r["correct"] for r in rows if r["round"] == j) for j in (0, 1)]
    tokens = lambda k: sum(r["usage"].get(k, 0) for r in rows)
    qualifies = min(rounds) >= 7 and not defects
    return dict(
        n=len(rows),
        firstPass=good,
        byRound=rounds,
        qualifies=qualifies,
        resolutionsPerHour=clean(good * 3600000 / sum(times)) if qualifies else None,
        observedCorrectPerHour=clean(good * 3600000 / sum(times)),
        wallMs=sum(times),
        medianMs=statistics.median(times),
        p95NearestRankMs=times[math.ceil(len(rows) * 0.95) - 1],
        inputTokens=tokens("inputTokens"),
        outputTokens=tokens("outputTokens"),
        peakSampleKiB=max(r["rssKiB"] for r in rows),
        cutRequests=sum(r["cut"] for r in rows),
        errors=dict(Counter(r["error"] for r in rows if r.get("error"))),
        unsupported=defects,
        expectedCitations=len(answers),
        rightCitations=sum(r["cited"] for r in claims),
        attemptedCitations=len(claims),
        exactValues=sum(r["exact"] for r in answers),
        gapsWithheld=sum(r.get("expectedGap", False) and r["abstain"] for r in rows),
        unnecessaryAbstentions=sum(r["abstain"] for r in answers),
    )


indexed = {(r["id"], r["round"], r["arm"]): r for r in rows}
diff = [
    int(r["correct"]) - int(indexed[r["id"], r["round"], "slice"]["correct"])
    for r in rows
    if r["arm"] == "selected"
]
# Each family gets one vote. A second ordering or trial is not independent.
ids = sorted(set(r["id"].replace("-reversed", "") for r in rows))
byFamily = []
for id in ids:

    def mean(arm):
        return statistics.mean(
            r["correct"]
            for r in rows
            if r["arm"] == arm and r["id"].replace("-reversed", "") == id
        )

    byFamily.append(mean("selected") - mean("slice"))
# Exact enumeration of the 7^7 ordinary cluster resamples.
dist = sorted(sum(s) / len(ids) for s in itertools.product(byFamily, repeat=len(ids)))
print(
    json.dumps(
        dict(
            fixtures=cold["fixtures"],
            coldMs=cold["ms"],
            slice=summarize([r for r in rows if r["arm"] == "slice"]),
            selected=summarize([r for r in rows if r["arm"] == "selected"]),
            wins=diff.count(1),
            losses=diff.count(-1),
            ties=diff.count(0),
            families=len(ids),
            equalFamilyGain=clean(statistics.mean(byFamily)),
            descriptiveBootstrap=[
                clean(dist[int(p * len(dist))]) for p in (0.025, 0.975)
            ],
        ),
        indent=2,
    )
)
