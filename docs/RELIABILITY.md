# Serving a public Exploration

The public service runs the reviewed deterministic engine. The Mac editions use their own readers and private Libraries. Public submissions never enter model training. This page describes the controlled tests on 19 December 2026. A GitHub Checks run establishes the state of an artifact. See the [deployment history](https://github.com/MoRohn/OpenExplora/deployments) for activation and [releases](https://github.com/MoRohn/OpenExplora/releases) for approved pairs.

## What changed

The [upstream starting point](https://github.com/MoRohn/OpenExplora/tree/e16cf718e3649dcdb546c8a6c8387f96b6a80782) predates the signed Mac source at [7b830a2](https://github.com/MoRohn/OpenExplora/tree/7b830a28e34342332afddb4555e3829ad4bb6051). At inspection, DNS used the registrar's default alias. No OpenExplora web service was running on the proposed server. The control is the frozen local web build with a single fresh subprocess per step. The [pilot](https://github.com/MoRohn/OpenExplora/commit/85fa796da0d584cf2afa506700fdbd3825fc03da) uses a short-lived process for steps belonging to the same Exploration. The result verifier still starts independently.

1. A browser accepts the publication terms and sends a session-bound ticket. A retry with the same inputs recovers the saved receipt even during a pause. A busy response includes a 60-second retry hint and spends no entitlement. The signed baseline already counted arrivals by receipt creation. Updating a status cannot extend the window.
2. SQLite WAL with FULL synchronization owns the receipt, record, lease and charge. One process locks a separate writer database for its lifetime. The ready index selects the least recently advanced record, with row order breaking ties. Every step competes again. Quick check allows 30 seconds and Deep dive allows 60 seconds publicly. The latter stays Deep even under load.
3. A public worker gets a bounded input and read permissions. Source reuse requires the same run and ordered source identities. No session shares a process with another session. Six steps, three idle seconds, a fault, a cancellation or a 96 MiB worker high-water mark ends reuse. Input is limited to 4 MiB and response to 2 MB. One active step per run. Pause, stop and withdrawal cancel active work. Lease identity, current status, position and expiry constrain settlement.
4. Public steps leave 750 ms for verification and completion where the study governor has no larger dedicated reserve. The verifier also leaves 100 ms for persistence. Budget exhaustion can stop the work. Only checked terminal results become complete. The browser renders the record and prepares offline exports. Review excerpts retain original offsets, duplicate counts and uncertainty when mandatory context is incomplete. The source text and independently checkable computation remain intact.

## Measured tradeoffs

[Protocol](../evals/operations/protocol.md) · [Raw timings and drill evidence](serving-trials.json) · [Reproduction code](../evals/operations)

Synthetic arrivals on a fixed clock used isolated Linux amd64 under emulation on Apple silicon. The client, server, SQLite, child processes, page cache and independent client verification shared a one-CPU, 384 MiB cgroup with swap disabled. The separate TLS rehearsal exercised Caddy. The host observations below are read-only. Neither the timings nor the synthetic mix establish production visitor behavior.

Each cell with two numbers gives control then pilot. Counts are unique. Answers per minute include drain time and exclude justified abstentions. Completion is the mean across accepted work in milliseconds. The burst window lasted 30 seconds. Other rows lasted 60 seconds. All accepted outcomes were checked and exported. Retries recovered their original tickets. No failed, expired or unaccounted work appeared in these sweeps.

| Offers | Answers + abstentions | Deferred | Answers/min | Mean ms | Max queue ms | CPU seconds | Peak MiB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 Quick | 9 + 1 | 0 | 9 | 2102 → 1249 | 47 → 12 | 21.4 → 13.1 | 199 → 207 |
| 10 Deep | 9 + 1 | 0 | 9 | 2109 → 1239 | 17 → 47 | 21.2 → 13.2 | 202 → 203 |
| 10 mixed | 9 + 1 | 0 | 9 | 2138 → 1248 | 13 → 11 | 21.3 → 13.0 | 199 → 208 |
| 16 burst | 4 + 0 | 12 | 8 | 6466 → 6330 | 1364 → 1332 | 9.2 → 9.9 | 192 → 192 |
| 20 overload | 11 + 1 | 8 | 11 | 2282 → 1243 | 602 → 13 | 25.0 → 15.3 | 197 → 207 |

* The arrival cap dominates sustained yield. Two separate 12-offer minutes each delivered 11 answers and one justified abstention. Across 24 observations, nearest-rank p50 / p95 / p99 in ms were 7 / 29 / 31 for acknowledgement, 13 / 115 / 121 for first status, 3 / 11 / 11 for first queue wait and 1124 / 2031 / 2184 for completion. The upper percentile is just the maximum here. Client replay took 4 / 47 / 48 ms. The slowest archive poll across these trials was 25 ms.
* Shorter, denser groups of 12 arrivals spaced 1.4 seconds apart produced 10 answers, one abstention and one deferral in both control trials. The pilot produced 11 answers and one abstention twice with all accepted. Mean completion fell from 6277 and 5834 ms to 1129 and 1104 ms. These windows cannot repeat inside one policy minute.
* At 1.6-second intervals, changing just process reuse cut mean completion from 4706 and 4769 ms to 1129 and 1172 ms. In the integrated mixed minute, 31 steps used 10 starts and 21 reuses. Worker time was 5309 ms, verifier time 5741 ms and commit time 80 ms. CPU cost per supported outcome including abstentions fell from 2.13 to 1.30 seconds. The WAL measured 3.5 MB. The ready lookup used its expression index. No database migration or larger broker is justified by this test.
* Two reusable lanes reached 266 MiB in a correlated burst and averaged 6628 ms against 199 MiB and 6192 ms for one lane in the same variant test. The second lane did not raise admission. Reserve about 120 MiB for the main process and test overhead, 86 MiB for a separate verifier and 64 MiB safety space. With an observed worker peak around 86 MiB, only one fits conservatively. The two-lane experiment was isolated. Four lanes were excluded. Never add PSS, RSS and cgroup totals together.
* The public research path uses FTS5 and controlled identifier joins. It builds one index at the discovery step, reuses the trace in later steps and independently replays the calculation. A cross-session index, an extra search tree or an inference model would add isolation or compute costs. No public model or weights were changed. The link test recovered one otherwise unavailable comparison. A one-query limit correctly left both questions unresolved.
* In 12 synthetic source-review cases from four instrument families, the leading excerpts, lexical ranking and deduplication alone surfaced zero target amendments. Exact identifiers and the final coverage policy each surfaced all 12. All four long clipped cases explicitly call for review. This measures export coverage, not 12 newly solved scientific questions. Pottery, shield, matched kelp observations, corrections, 180-row arithmetic and missing inputs have independent expected decisions. Real-world generalization remains unmeasured.

## Resource and incident policy

The proposed x86 Linux vServer reported one vCPU, 927 MiB RAM and 2 GiB swap. The provider CPU sharing tier was unavailable. Docker had no tighter parent quota. The existing proxy and second container used about 30 and 50 MiB. Across 61 samples over five minutes, available RAM stayed above 571 MiB, CPU steal was zero and peak ten-second CPU pressure was 2.32%. Memory and I/O pressure read zero. The root disk averaged 0.24 ms per read and 0.26 ms per write over 34 reads and 552 writes. No volume I/O occurred during this window. Root had 5.8 GiB and about 957k inodes free. The new 60 GB volume had about 56 GiB and 3.8M inodes available.

Run one worker with reuse. Plan for 10 spaced arrivals per minute, two below the hard limit. Four outstanding, 8 MiB pending input, 1,000 retained receipts and 512 MiB live database pages are independent guards. Only admission receipts expire after 24 hours. A separate sweep deletes publications after 90 days of inactivity. Only a session and collection tombstone persists. For conservative fallback set `OE_REUSE=0` in the operator environment and recreate the same single worker during a drain. Consider more CPU only after repeated queue delays above five seconds with CPU pressure at design load. If sustained memory pressure or OOM comes first, reduce admissions and remeasure on a larger memory tier before adding workers. Provider pricing and hardware throughput were not verified.

Every five seconds the [health controller](../engine/serving.mjs) samples queue age, cgroup use less inactive file cache, pressure, WAL size, free bytes and inodes, GC and event-loop lag. Two consecutive samples above 76% memory, 300 ms lag, five seconds oldest wait or 10% memory pressure reduce capacity and evict idle processes. Pause at 92%, below 1 GB free or below 1,000 free inodes. A stale canary, two failures or 20 seconds waiting degrades research. Both modes share verification so neither may bypass that pause. Healthy readings ramp up over five samples. Read and export paths remain available while the store is usable.

The idle synthetic check uses a separate temporary archive, commits known group means, verifies and reads them back, then removes its namespace. It runs at most every 90 seconds during health and retries after 30 seconds on failure. External checks use `/livez`, `/readyz`, the versioned client, release pair, TLS and archive listing. Loopback readiness includes extra counters. The [monitor](../ops/monitor.mjs) accepts an operator-owned settings file with `origin`, `environment`, `current` (service revision), `previous`, `asset` (app.js digest), `macs` (Standard and Lite digests joined by a comma), `evidence` and `runbook`. A second instance with `watch` pointing at a replicated heartbeat file checks the monitor. An optional private `telemetry` file supplies UTC epoch milliseconds in `at`, loopback counters, backup and restore ages in ms, OOM deltas, deployment failures, report flags and up to 360 minute bins with `t,total,bad`.

```sh
node ops/monitor.mjs "$CONFIG" "$STATE" loop
node ops/monitor.mjs "$CONFIG" "$STATE" ack verifier
node evals/operations/alerts.mjs
```

Probe every 20 seconds. Outages persist 60 seconds and verifier or queue faults 30 seconds before notification. Warnings generally require 120 seconds. Resolution takes 30 seconds and unacknowledged incidents escalate after five minutes. An epoch-ms `silenceUntil` suppresses maintenance for up to one hour. Provision separate approved HTTPS receivers through `OE_ALERT_PAGE`, `OE_ALERT_WARN` and `OE_ALERT_FALLBACK` only after authorization. This release used private loopback tests only. A broken primary generated fallback opening, escalation and recovery messages. Independent delivery and human acknowledgement remain unverified. The 99.9% monthly external and 99% timely accepted targets require longer observation.

For an incident, check DNS and TLS, compare the deployment revision with the immutable manifest and inspect local readiness. Send SIGUSR2 to pause admissions and claims. Verify zero active leases before changing a binary. Preserve storage on suspected corruption. Restore capacity only after checks pass, then send SIGHUP and verify new canary progress. Never clear receipts to reopen intake.

## Reproduce in isolation

Use Node 24.24.0, a local Docker daemon and installed Playwright browsers. Create a private evidence directory. Set `OE_RELEASE_IMAGE` to the locally loaded Linux image, or build a local test image with the public Dockerfile. Use comparable isolated machines for performance comparisons. Do not aim the traffic tools at a public service.

```sh
npm ci --ignore-scripts
npm run audit:public
npm test
npm run kernel && npm test
npm run example
node evals/operations/quality.mjs
python3 -B evals/operations/compatibility.py
export OE_REUSE=1 OE_CANARY=1 OE_WORKERS=1
bash evals/operations/sweep.sh "$OUT/sweep"
node evals/operations/summary.mjs "$OUT"/sweep/*.json
COUNT=12 GAP=5000 WINDOW=60000 bash evals/operations/bench.sh
COUNT=12 GAP=1400 WINDOW=16500 bash evals/operations/bench.sh
bash evals/operations/profile.sh "$OUT/profile"
bash evals/qualification/launch.sh --downloads
node evals/operations/recovery.mjs "$OUT/recovery.json" "$PREVIOUS_SOURCE"
OE_REVERSE=1 node evals/operations/recovery.mjs "$OUT/reverse.json" "$PREVIOUS_SOURCE"
bash evals/operations/soak.sh "$OUT/soak"
```

The disposable profiler recorded 115 allocation samples. Three idle readings after equal work showed server RSS of 109, 113 and 114 MiB, inactive file cache of 1.7, 2.8 and 3.9 MiB and no OOM. Maximum sampled summed proportional memory was 207 MiB. Short samples cannot exclude a slow leak. The separate sustained run holds one disposable archive for 96 quarter-hour rounds, including a burst every fourth round. Check every completed JSON file, the health log and the end timestamp before claiming a full day.

## Promotion and recovery

This is a coupled release. A versioned site may change independently while the signed Mac pair and record contract remain fixed. Use semantic versions for public release tags and a separate Mac build number. Record the exact site commit, Mac source commit, verified ZIP sizes and digests in the manifest. A pair change requires another compatibility rehearsal. Never substitute a development ZIP.

[Checks](../.github/workflows/checks.yml) build the Linux image on main after tests, load and stage it privately, exercise isolated TLS and synthetic downloads, and attest the tarball. The [operator workflow](../.github/workflows/promotion.yml) is manual. No production SSH credentials are included. If enabling it, require protected production reviewers and main-only deployments first. Provide a dedicated restricted deploy account, `OE_DEPLOY_KEY`, `OE_KNOWN_HOSTS` and `OE_TARGET` only to the protected job. The initial operator can instead use a trusted local SSH identity. Pin the active SHA, or use `empty` only for first activation. Keep an independent copy of each attested bundle and verification material beyond the 30-day artifact retention.

```sh
export OE_VERIFIED_MANIFEST="$OUT/pair.json"
OE_VERIFY_ONLY=1 bash ops/promote.sh promote "$RUN" "$ACTIVE_SHA"
# Only for an approved deployment with the server preflight complete
OE_TARGET="$DESTINATION" bash ops/promote.sh promote "$RUN" "$ACTIVE_SHA"
node ops/smoke.mjs "$OE_VERIFIED_MANIFEST"
# Only after confirming compatibility and backing up the current archive
OE_TARGET="$DESTINATION" bash ops/promote.sh rollback "$LAST_GOOD_RUN" "$FAILED_SHA"
node ops/smoke.mjs "$OE_VERIFIED_MANIFEST"
```

Use [the download procedure](RELEASE.md#combined-website-and-mac-downloads). Create a root-owned private `/opt/openexplora/.env` with the three download settings, `OE_VOLUME` as the expected mount and `OE_DEVICE` as the persistent block device. Keep the parent restricted. Bind just the verified directory read-only into the worker. The active database stays on local Docker storage. Attach only the proxy to the internal network. A server backup does [not include the attached volume](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/). Keep final ZIPs and their digests independently on the signing Mac.

The switch verifies provenance and byte hashes, locks deployment, compares the previous release, checks schemas and disk space, drains active leases and replaces one worker. Prior versioned assets remain mounted read-only. The switch checks both complete payloads and waits for a healthy canary. Failure triggers one compatible binary recovery. Verify the history and current link after an interrupted switch. If the binary is incompatible, keep admissions paused and fix forward. Never run two live schedulers, delete the public volume or restore a stale backup to undo code. A single server can interrupt active transfers. Resume against the same ETag. Hotfixes use the same gates.

Use the matching source checkout and a restricted local archive path for [online backup](../ops/archive.mjs). The SQLite backup captures a consistent database including full source bytes. Restore checks the digest, integrity and schema, reconstructs sources by hash and replays and exports completed records. Store the matching release, runtime settings and manifests under separate restricted access. Before subsequent promotions, record a successful fresh backup in `/opt/openexplora/backup-ok` within one hour. Do not place raw archives or credentials in GitHub. Reconcile withdrawals and moderation against the latest removal log before restoring in isolation. Never serve an unreconciled backup. Public schema 3 refuses downgrade to expiry-capable releases. Use only another schema 3 release for rollback.

```sh
node ops/archive.mjs snapshot "$PUBLIC_DIR" "$NEW_SNAPSHOT" "$REVISION"
node ops/archive.mjs restore "$NEW_SNAPSHOT" "$NEW_EMPTY_PARENT/public"
```

Two drills each saved four acknowledged records, checked retries and charges, detected a broken verifier in about 65 seconds with a healthy homepage, continued serving previous results, rolled the binary back and restored all four into a fresh store. One also crashed after the durable receipt and before the acknowledgement. Snapshot restoration through replay took 81 ms on these tiny stores. Both then accepted new work and generated a recovery event. The monitor used a private sink. No recovery time for total host loss can be guaranteed without separately protected backups and a full infrastructure restore. The provisional targets are one hour of maximum loss and four hours to restore once off-host backups and recovery infrastructure are provisioned. Routine restarts target zero lost acknowledgements.

| Decision area | Evidence boundary |
| --- | --- |
| Research quality | GO for the labeled controls. Broader field evidence is insufficient. |
| Load | GO for 10 spaced offers/minute on the replica. Production capacity is conditional. |
| Memory | CONDITIONAL GO within the tested single-worker limit. Long-term stability remains open. |
| Degradation | GO for the rehearsed pressure, pause and verifier scenarios. |
| Notification | GO for loopback delivery. Independent delivery has insufficient evidence. |
| Recovery | GO for the rehearsed restart and small restore. NO-GO for a guaranteed host-loss objective. |
| Release | CONDITIONAL GO after artifact verification, both Mac gates and an approved switch. Production and external delivery require separate evidence. |
