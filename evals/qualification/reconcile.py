"""Compile private observations only. A planned test never becomes a passing observation."""

import sys, json, csv, collections, re, hashlib
from pathlib import Path

q = Path(sys.argv[1]).resolve()
base = q / "baseline"
rc = q / "rc"


def read(p):
    path = q / p
    return json.loads(path.read_text()) if path.is_file() else {}


def rows(f):
    with (base / f).open() as stream:
        return list(csv.DictReader(stream))


original = rows("findings.csv")
coverage = rows("coverage.csv")
counts = rows("counts.csv")[0]
assert len(coverage) == int(counts["total"]) == 565 and len(original) == 14
assert all(
    int(counts[k]) == n
    for k, n in collections.Counter(x["status"] for x in coverage).items()
)


def loadlog(path):
    return dict(x.split() for x in (q / path).read_text().splitlines())


logs = {
    **loadlog("logs/status"),
    **loadlog("final/logs/status"),
    **loadlog("rc/logs/status"),
}
root = "rc/results/"
reports = {
    e: read(root + "operations/" + e + "/result.json") for e in ["Lite", "Standard"]
}
guest = {r["key"]: r for r in read(root + "guest.json")}
j = read(root + "journey3/journey.json")
m = read(root + "offline/readers.json")
site = read(root + "site/surface.json")
repro = read(root + "repro.json")
suite = (q / "logs/native-retest").read_text()
entries = []
tests = {}
mac = ["Standard", "Lite"]
shared = ["Web"] + mac
directions = [
    "Web→Standard",
    "Web→Lite",
    "Standard→Lite",
    "Lite→Standard",
    "Lite→Lite",
    "Standard→Standard",
]
actions = {
    "G01": (
        "web/intake.js",
        "Read all 13 pages and block over-limit input. Repeat with scanned and mixed pages.",
    ),
    "G02": (
        "web/intake.js",
        "Inspect both sheets, date, formula and column 201. Require manual transcription for ambiguous tables. Check more vendor formats.",
    ),
    "G03": (
        "web/app.js",
        "Check every rendered counter, especially sensor feedback after native training, against the stored units.",
    ),
    "G04": (
        "web/field-studies.js",
        "Replay all 23 historic guest choices and each new example with fresh sessions. Keep arbitrary URLs blocked.",
    ),
    "G05": (
        "mac/Launcher.swift",
        "Use a clean account and signed build. Recheck Finder, login, physical sleep and battery recovery.",
    ),
    "G06": (
        "engine/requests.mjs",
        "Compare final model input and paired opposite answers on unseen sources including detached leads.",
    ),
    "G07": (
        "engine/classifier.mjs",
        "Match both sealed nearest-neighbor vectors exactly and emit no accuracy without labels.",
    ),
    "G08": (
        "engine/training.mjs",
        "Keep successors quarantined. Repeat three matched generations on fresh families including false confidence and retention.",
    ),
    "G09": (
        "engine/queue.mjs",
        "Reconcile model and attempt costs across kill, retry and withdrawal. Await authorization for separate 24-hour runs.",
    ),
    "G10": (
        "docs/inventory.json",
        "Obtain missing input and model provenance, review redistribution and require a clean audit before distribution.",
    ),
    "G11": (
        "mac/edition.py",
        "Repeat three clean installs, corrupt-weight recovery, interruption and cold starts within budget on intended hardware.",
    ),
    "G12": (
        "web/app.js",
        "Exercise remaining controls, VoiceOver and zoom. Run five authorized unfamiliar readers per target.",
    ),
    "G13": (
        "web/app.js",
        "Restore a saved question in the same tab, discard it and confirm disappearance. Check expiry and storage denial separately.",
    ),
    "G14": (
        "web/app.js",
        "Audit every export and nested ancestor with separate markers. Capture denied and allowed traffic independently.",
    ),
}


def register(
    key, source, raw, targets, owner, action, checks, kind="case", severity=None
):
    assert targets and key not in tests and action
    expected = raw.get("acceptance") or raw.get("expected") or action
    outcomes = {}
    for t in targets:
        passed, proof, verdict = checks(t)
        if passed:
            assert proof and (q / proof).is_file() and (q / proof).stat().st_size, (
                key,
                proof,
            )
            assert verdict in ["fixed and verified", "already resolved", "pass"]
        else:
            assert verdict in [
                "blocked",
                "open defect",
                "unfinished enhancement",
                "inconclusive",
                "not repeated",
                "historical N/A",
            ]
        outcomes[t] = {
            "outcome": verdict,
            "passed": bool(passed),
            "after": proof,
            "remaining": None if passed else action,
        }
    tests[key] = {
        "test": "test-" + key,
        "expected": expected,
        "targets": list(targets),
        "reproduce": raw.get("reproduction", raw.get("action", action)),
    }
    entries.append(
        dict(
            id=key,
            kind=kind,
            source=source,
            original=raw,
            severity=severity or raw.get("severity") or "unrated",
            build=raw.get("build", "local candidate"),
            journey=raw.get("claim", raw.get("surface", key)),
            before=raw.get("links", raw.get("evidence", source)),
            expected=expected,
            observed=raw.get(
                "actual", raw.get("observation", "See target observations")
            ),
            first=raw.get("transition", owner),
            cause=raw.get(
                "cause", "See original observation. No additional causal attribution."
            ),
            component=owner,
            change=raw.get("repair", action),
            dependencies=raw.get(
                "dependencies", raw.get("prerequisites", "Isolated test environment")
            ),
            test="test-" + key,
            targets=outcomes,
            releaseImpact="Gate affected scope until retest"
            if not all(v["passed"] for v in outcomes.values())
            else "Bounded tested scope only",
        )
    )


def op(t):
    return root + "operations/" + t + "/result.json"


def ruled(p, file, success="pass", failure="inconclusive"):
    return (bool(p), file if (q / file).is_file() else None, success if p else failure)


def gcheck(k, t):
    a = reports.get(t, {})
    proof = op(t)
    if k == "G04":
        return ruled(
            logs.get("guest") == "0"
            and len(guest) >= 23
            and all(x.get("rendered") for x in guest.values()),
            root + "guest.json",
            "fixed and verified",
        )
    if k == "G07":
        return ruled(
            a.get("iris", {}).get("hits") == dict(first=21, all=29)
            and a.get("wine", {}).get("hits") == dict(first=23, all=25),
            proof,
            "fixed and verified",
        )
    if k == "G13":
        path = root + "extended2/" + t + "/result.json"
        extra = read(path)
        return ruled(
            extra.get("pass")
            and extra.get("draft")
            and all(
                extra.get("G13", {}).get(key)
                for key in (
                    "unicode",
                    "attachmentsExcluded",
                    "simulatedExpiry",
                    "deniedWrite",
                )
            ),
            path,
            "fixed and verified",
        )
    if k == "G10":
        return ruled(False, "rc/logs/open", failure="blocked")
    if k in ("G05", "G09", "G12", "G11"):
        return ruled(False, root + "offline/readers.json", failure="blocked")
    if k == "G08":
        return ruled(
            False, root + "native-learning.json", failure="unfinished enhancement"
        )
    return ruled(
        False,
        {"G06": "final/logs/evidence", "G14": root + "integrated/native.json"}.get(
            k, proof
        ),
    )


for f in original:
    k = f["id"]
    targets = (
        ["Web"]
        if k == "G04"
        else ["Standard"]
        if k == "G08"
        else shared
        if k in ["G10", "G12", "G14", "G03", "G01", "G02", "G07", "G09"]
        else mac
    )

    def run(t):
        if t == "Web" and k == "G07":
            return ruled(
                logs.get("web-classifier") == "0",
                "rc/results/web-classifier.json",
                "fixed and verified",
            )
        return gcheck(k, t)

    register(
        k, "baseline/findings.csv", f, targets, *actions[k], run, "original finding"
    )
dev = [
    "build",
    "js",
    "verify",
    "kernel",
    "native-retest",
    "examples",
    "eval",
    "deep",
    "mission",
    "evidence",
    "procedures-check",
    "continuity",
    "discovery",
    "open",
    "render-mission",
    "rollback",
    "render-procedures",
    "native-retest",
    "models",
    "models",
    "assisted",
    "learning-render",
]
for row in coverage:
    k = row["id"]
    mode = row["mode"]
    targets = {
        "demo": ["Web"],
        "bundle": mac,
        "native": mac,
        "developer": ["Engineering"],
        "source": ["Source"],
        "viewer": ["Viewer"],
    }.get(mode, shared)

    def case(t):
        a = reports.get(t, {})
        if k.startswith("GUEST-") or k in ["UI-002-demo", "UI-058-demo", "UI-059-demo"]:
            if row["action"].startswith("sample:"):
                assert row["action"] in guest
            return ruled(
                logs.get("guest") == "0",
                root + "guest.json",
                "fixed and verified" if row["status"] == "Fail" else "already resolved",
            )
        if k.startswith("UNIT-"):
            return ruled(
                ("✔ " + row["action"] + " (") in suite,
                "logs/native-retest",
                "already resolved",
                "not repeated",
            )
        if k.startswith("DEV-"):
            name = dev[int(k.split("-")[1])]
            path = next(
                (
                    x + "logs/" + name
                    for x in ("final/", "", "rc/")
                    if (q / (x + "logs/" + name)).is_file()
                    and (q / (x + "logs/" + name)).stat().st_size
                ),
                "logs/status",
            )
            return ruled(
                logs.get(name) == "0" and k != "DEV-19",
                path,
                "already resolved",
                "blocked" if k == "DEV-13" else "inconclusive",
            )
        if k == "ACC-08":
            return gcheck("G13", t)
        if k in ["ACC-17", "ACC-18"]:
            return gcheck("G07", t)
        if k in ["ACC-12", "ACC-13", "ACC-14", "ACC-15", "ACC-16"]:
            code = ["E0", "E1", "E2", "S1", "S2"][int(k[-2:]) - 12]
            return ruled(
                code in a.get("uat", {}) and k != "ACC-15", op(t), "already resolved"
            )
        if k in ["ACC-04", "ACC-05", "UI-076-bundle", "UI-003-bundle"]:
            passed = {
                "ACC-04": "13.pdf" in a.get("uat", {}),
                "ACC-05": "log.xlsx" in a.get("uat", {}),
                "UI-076-bundle": "S2" in a.get("uat", {}),
                "UI-003-bundle": a.get("restored"),
            }[k]
            return ruled(
                passed,
                op(t),
                "fixed and verified",
            )
        if k in ["ACC-33", "ACC-46", "ACC-47", "ACC-48"]:
            return ruled(False, "baseline/REPORT.md", failure="blocked")
        return ruled(
            False,
            "baseline/coverage.csv",
            failure={
                "Fail": "open defect",
                "N/A": "historical N/A",
                "Blocked": "blocked",
                "Partial": "inconclusive",
                "Inconclusive": "inconclusive",
            }.get(row["status"], "not repeated"),
        )

    register(
        k,
        "baseline/coverage.csv",
        row,
        targets,
        row["path"],
        "Repeat "
        + row["action"]
        + " in "
        + mode
        + " with "
        + row["input"]
        + ". "
        + row["independent_check"],
        case,
        "historical case",
    )
for k, title, owner, condition, action, proof in [
    (
        "G15",
        "Concurrent writers on different ports",
        "server.mjs",
        repro["secondWriter"]["ready"] is False,
        "Reject a second service before accepting any writes.",
        "repro.json",
    ),
    (
        "G16",
        "Future Library schema accepted",
        "engine/queue.mjs",
        not repro["future"]["ready"],
        "Refuse version 900 without changing its schema.",
        "repro.json",
    ),
    (
        "G17",
        "Policy rollback bypassed through automated study",
        "engine/research.mjs",
        logs.get("rollback") == "0",
        "Require unresolved transfer after rollback and a direct-links policy trace.",
        "rollback",
    ),
    (
        "G18",
        "First launch exceeded the observation window",
        "mac/Launcher.swift",
        False,
        "Time three uncontended launches of a signed clean install on each supported Mac. Retain every timeout.",
        "offline/readers.json",
    ),
    (
        "G19",
        "Rapid restart after Glimmer occasionally exited",
        "mac/Launcher.swift",
        False,
        "Stress warm quit, contention and restart in both orders with jobs pending. Require no lost jobs or overlapping writers.",
        "offline/readers.json",
    ),
    (
        "G20",
        "Two native test timeouts and a missing procedure step during overlapping launches",
        "engine/queue.mjs",
        False,
        "Repeat the full native and procedure suites while installing a separate build. Confirm bounded retries, no partial success and all assertions.",
        "contract",
    ),
]:
    targets = ["Engineering"] if k == "G20" else mac

    def evidence(t):
        path = (
            "logs/rollback"
            if k == "G17"
            else "final/logs/native-tests"
            if k == "G20"
            else root + proof
        )
        if k in ["G15", "G16", "G17"]:
            path = op(t)
            ok = reports[t].get("pass") and reports[t].get(k, False)
            if k == "G17":
                ok = (
                    ok
                    and ok["status"] == "unavailable"
                    and ok["policy"] == "direct-links/1"
                )
        else:
            ok = condition
        return ruled(ok, path, "fixed and verified", "open defect")

    before = {
        "G17": "logs/trial5",
        "G18": "rc/logs/journey",
        "G19": "logs/offline",
        "G20": "final/logs/native-tests",
    }.get(k, "baseline/repro.json")
    register(
        k,
        before,
        {"claim": title, "actual": title},
        targets,
        owner,
        action,
        evidence,
        "new finding",
        "P1" if k in ["G15", "G16", "G17", "G19"] else "P2",
    )
family = {
    "W": [
        "Entry",
        "Intake",
        "Publication consent",
        "Execution",
        "Session resilience",
        "Result and reproduction",
        "Target small host",
    ],
    "M": [
        "Clean install",
        "Launch quit restart",
        "Archive and rollback",
        "Reader and offline checks",
        "Privacy",
    ],
    "H": [
        "Transfer",
        "Private continuation",
        "Damage and compatibility",
        "Portability",
    ],
    "R": [
        "Input fidelity",
        "Competing explanation",
        "Evidence survival",
        "Memory",
        "Private learning",
        "Scientific restraint",
    ],
    "A": ["Schedules", "Revision", "Recovery", "Endurance"],
    "U": ["Accessibility", "Unfamiliar readers", "Release operations"],
}
routes = {
    "W01": (
        "journey3/journey.json",
        "Verify the owned domain and activation links after separate launch authorization.",
    ),
    "W02": (
        "guest.json",
        "Render every guest sample and independently verify each result.",
    ),
    "W03": (
        "journey3/journey.json",
        "Verify preview cancellation, exact outgoing data and owner withdrawal.",
    ),
    "W04": (
        "load.json",
        "Complete every accepted constrained run within the time cap.",
    ),
    "W05": (
        "web-classifier.json",
        "Repeat lost acknowledgements, interrupted workers, expiry and two tabs on the target host.",
    ),
    "W06": (
        "journey3/journey.json",
        "Reproduce ten outputs with a trusted independent replay and inspect sensitivity.",
    ),
    "W07": (
        "load.json",
        "Repeat overload, disk limits and retention on the approved x86 staging host.",
    ),
    "M01": (
        "site/surface.json",
        "Install via Finder in a clean account and verify Apple acceptance.",
    ),
    "M02": (
        "offline/readers.json",
        "Repeat shutdown and immediate switching under load.",
    ),
    "M03": (
        "",
        "Restore stopped copies, preserve all revisions and roll back the previous core.",
    ),
    "M04": ("offline/readers.json", actions["G11"][1]),
    "M05": ("offline/readers.json", actions["G14"][1]),
    "H01": ("", "Compare parent, original digest, observations and duplicate import."),
    "H02": (
        "",
        "Fork a new private question with a held-back month. Verify independent identity and parent.",
    ),
    "H03": (
        "",
        "Reject corruption and future formats, check missing parents, legacy versions and linked snapshots.",
    ),
    "H04": (
        "",
        "Export and independently reproduce all supported record versions and richer dependencies.",
    ),
    "R01": ("", actions["G02"][1]),
    "R02": (
        "",
        "Match sealed predictions and independent calculations including disconfirmation on a second dataset.",
    ),
    "R03": ("", actions["G06"][1]),
    "R04": (
        "roadmap",
        "Test retrieval after withdrawal and rollback on the final edition.",
    ),
    "R05": ("native-learning.json", actions["G08"][1]),
    "R06": (
        "",
        "Require deferral without a setup cost and no comparison before loads arrive.",
    ),
    "A01": ("", "Repeat all modes with physical idle and battery transitions."),
    "A02": ("", "Join a shuffled table and correct the comparison exactly once."),
    "A03": (
        "",
        "Interrupt a commit, replay and reconcile charges and persisted stops.",
    ),
    "A04": ("", actions["G09"][1]),
    "U01": ("journey3/journey.json", actions["G12"][1]),
    "U02": ("", actions["G12"][1]),
    "U03": ("site/surface.json", actions["G10"][1]),
}
for group, names in family.items():
    for i, title in enumerate(names, 1):
        k = group + str(i).zfill(2)
        targets = (
            ["Web"]
            if group == "W"
            else directions
            if group == "H"
            else shared
            if group == "U"
            else mac
        )
        path, action = routes[k]

        def outcome(t):
            dest = t.split("→")[-1]
            a = reports.get(dest, {})
            if group == "H":
                web = t.startswith("Web")
                ok = (
                    m.get("pass")
                    and m.get("lite", {}).get("observations")
                    == m.get("glimmer", {}).get("observations")
                    == 4
                    if web
                    else a.get("pass")
                    and any(
                        x["from"] == t.split("→")[0].lower()
                        for x in a.get("transfers", [])
                    )
                )
                return ruled(
                    ok and (k == "H01" or k == "H02" and web),
                    root + "offline/readers.json" if web else op(dest),
                )
            proof = root + path if path else op(dest)
            if k == "R04":
                proof = "rc/logs/native-roadmap"
            if k in ["U02", "A04"]:
                proof = "baseline/REPORT.md"
            if k == "U03":
                proof = "rc/logs/open"
            valid = {
                "W02": logs.get("guest") == "0",
                "W03": j.get("journeyComplete") and j.get("withdrawn"),
                "W04": read(root + "load.json").get("pass"),
                "W06": j.get("journeyComplete")
                and "10 outputs" in j.get("reproduction", ""),
                "M03": a.get("restored") and a.get("rollback"),
                "R02": a.get("pass"),
                "R06": a.get("uat", {}).get("E0") and a.get("pass"),
                "A02": a.get("pass"),
            }
            return ruled(
                valid.get(k, False),
                proof,
                failure="blocked"
                if k in ["W01", "W07", "M01", "A04", "U02", "U03"]
                else "inconclusive",
            )

        register(
            k,
            "Reconstructed production brief",
            dict(claim=title),
            targets,
            "evals/qualification" if group != "W" else "evals/product",
            action,
            outcome,
            "family",
        )
assert len(routes) == 29
assert len(entries) == len(tests) == 565 + 14 + 6 + 29
assert {x["id"] for x in coverage + original} == {
    x["id"] for x in entries if x["kind"].startswith(("original", "historical"))
}
totals = {}
for row in entries:
    test = tests[row["id"]]
    assert (
        row["test"] == test["test"]
        and set(test["targets"]) == set(row["targets"])
        and row["targets"]
    )
    for t, v in row["targets"].items():
        assert v["outcome"] and (
            not v["passed"]
            or v["after"]
            and v["outcome"] not in ("blocked", "not repeated", "inconclusive")
        )
        if v["passed"] and row["id"].startswith("UNIT-"):
            assert "# SKIP" not in next(
                x for x in suite.splitlines() if test["reproduce"] in x
            )
        a = totals.setdefault(row["kind"], {}).setdefault(t, collections.Counter())
        a[v["outcome"]] += 1
summary = dict(
    reconciliation="IDs and evidence links only. Open outcomes are not passes.",
    original=len(original),
    coverage=len(coverage),
    added=6,
    families=len(routes),
    records=len(entries),
    totals=totals,
)
for path, obj in [
    ("register.json", {"tests": tests, "entries": entries}),
    ("counts.json", summary),
]:
    (rc / path).write_text(json.dumps(obj, ensure_ascii=False, indent=2))
with (rc / "matrix.csv").open("w") as f:
    w = csv.writer(f)
    w.writerow(
        ["id", "scope", "target", "outcome", "source", "test", "evidence", "required"]
    )
    for x in entries:
        for t, v in x["targets"].items():
            w.writerow(
                [
                    x["id"],
                    x["kind"],
                    t,
                    v["outcome"],
                    x["source"],
                    x["test"],
                    v["after"],
                    v["remaining"],
                ]
            )
print(
    len(entries),
    "unique IDs",
    sum(len(e["targets"]) for e in entries),
    "target outcomes",
)
