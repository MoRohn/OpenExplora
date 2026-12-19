# What decision did the Exploration change?

The [earlier Studio](renders/mission/before.png) accepted a six-minute monitor question in plain English and [returned no source](renders/mission/before-result.png). The planner needed a special header. The [new Studio](renders/mission/studio.png) asks for the problem, [reviews the objective](renders/mission/review.png) and [returns a schedule](renders/mission/timing.png). The decisive change is that an assumption can change which alternatives the worker evaluates.

## Evidence for the product decisions

| Need | What broke or could go wrong | Decision and check |
| --- | --- | --- |
| Start without credentials | A new user could infer that a model was required. | Start in the composer. Node alone serves [local and public modes](OPERATIONS.md). [Browser exercise](../tools/mission-demo.mjs) starts empty. |
| Bring imperfect evidence | A transcript can contradict OCR. A shared identifier can also be incidental. | Keep reviewed extracts and units. [Conflict view](renders/mission/connections.png) and [negative cases](../tests/mission.test.mjs) cover different dates, units, identifiers and the unrelated E72 reference. |
| Review the intended outcome | The two packing questions both produced a true six-item example that answered neither question. | Record the binding rule and compare feasible allocations on identical cases. [Optional](../examples/mission-packing.zip) and [mandatory](../examples/mission-handling.zip) runs have different limits, choices and totals. |
| Run, redirect or wait | Closing a browser can look like stopping a service. A stale worker can outlive its inputs. | Keep finite runs, visible budgets and separate standing controls. [Restart, cancellation, revocation and lease tests](../tests/continuity.test.mjs) exercise the queue. |
| Distinguish a signal from an artifact | A periodic dip also appears in the control. | Keep a reserved interval and a second detector protocol. [Science](../examples/mission-science.zip) and [changed control](../tests/mission.test.mjs). |
| Return to a decision | Related work outside the first 100 entries could be missed. | Index eligible history, retain revisions and show material changes. [Workload and timer correction](CONTINUITY.md) and [browser replay](../tools/continuity-demo.mjs). |
| Transfer a useful test | A prior finding can leak another population into a comparison. | A reef reversal suggests stratifying a materials study by humidity. Enabling transfer changes the experiment and reverses the pooled finding. Disabling it retains the pooled comparison. [Paired regression](../tests/mission.test.mjs), [learning and rollback](../tests/discovery.test.mjs). |
| Share or challenge a result | A screenshot loses source rows. An archive can disclose earlier extracts. | Bundle the decision, evidence and checker. Review before public submission. [Independent public store and continuation](../tools/example.mjs), [record and export checks](RECORDS.md). |

## Equivalent-input comparison

Run `npm run eval:mission` in a checkout with [the reference commit](https://github.com/MoRohn/OpenExplora/tree/1d4392223eaca5809bcccdaf7d2ce9018ed3facc), Git, tar and unzip. It writes the [measurements](mission-results.json) and [compression record](../examples/compression.json). One pass per version on the same 48 GiB Apple M4 Pro, Node 24.24.0, new stores, run once, normal 60-second limit and no inference. Timings include planning, queue and verification, excluding browser and human time. The outcome predicates live in the [evaluation](../evals/mission.mjs), outside the plan. A passing check requires a relevant, replayable result. It says nothing about adoption.

| Attempt | Earlier ms | Current ms | What counted |
| --- | ---: | ---: | --- |
| Monitor | 34 | 276 | Only current produced worst-case coverage of 50 after checking 7,776 schedules. |
| Fewer boxes | 309 | 330 | Only current measured zero savings from the cap. |
| Required handling rule | 301 | 325 | Only current checked the feasible minimum of 16,023. |
| Passage selection | 124 | 163 | Both detected the lost exception. |
| Light curve | 96 | 129 | Both found shared dimming. |
| Unexplained outage | 31 | 65 | Neither identified a cause. Obtain incident logs and a comparison period. |

**2/6 → 5/6** on these development questions. The two wrong-scope packing answers and one missing routing decision are separate from the unanswered outage. No incorrect recommendation was detected among the five checked cases. No manual corrections during either run. Total elapsed time rose from 895 to 1,288 ms. Summed recorded worker time rose from 833 to 1,105 ms. Largest reported step peak was 70,976 versus 64,720 KiB. The latter excludes the full application. The repeated packing objective makes this a targeted regression suite, unsuitable for estimating general success rates.

The [packing audit](../engine/cost.mjs) counts integer lists at 14 and 15 kg, total weight at most two loads, excluding reductions by common factors. First-fit decreasing uses 10,733 boxes without the cap. Exact placement uses 10,657. With the cap both compliant options use 16,023. Switching from unrestricted first fit costs 5,290 boxes across the study. The changed optimum explains the 76 disappearing failures. The [optional](renders/mission/packing.png) and [required](renders/mission/handling.png) recommendations preserve that distinction.

## Why the shorter prompt stayed experimental

Correctness took priority over inference cost. We kept the full baseline despite a cheaper selection recovering all required passages. The Studio checks evidence retention deterministically. A separate [on-device trial](../evals/evidence-policy.mjs) scored all and only required source IDs on the same three synthetic questions with pinned SmolLM3 Q4_K_M, seed 17. [Per-question results](evidence-policy.json) include token counts and sampled server RSS, around 2.18 GiB.

| Selection | Whitespace tokens | Required passages | Supported answers | Prompt tokens | Summed request ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Full | 45 | 6/6 | 1/3 | 207 | 517 |
| Two passages | 28 | 5/6 | 1/3 | 172 | 383 |
| Two plus qualifiers | 33 | 6/6 | 0/3 | 183 | 399 |

Set `OE_WEIGHTS` and `OE_LLAMA_SERVER` to the pinned GGUF and compatible executable, create `.work` and run `npm run eval:evidence` on macOS. These are sequential calls and a small, visible development set. Rerun on unseen material before changing defaults.

## An unfamiliar question

Which lossless representation uses fewer bytes on our own exports? The operator chose four published ZIPs, compressed their JSON and HTML with gzip level 5 and Brotli quality 5, checked all 16 byte-for-byte decompressions and supplied two independent extracts. One contained stream keys, codec and bytes. The second gave file type in reverse order. There was no supplied solution or collection tag.

The standing question matched every stream, recomputed means within each file type and [preserved the inputs](../examples/compression.json). Brotli averaged 349.25 fewer bytes for JSON and 530.5 fewer for HTML, four files each. Test Brotli for storage of these formats. Measure CPU, decode compatibility and a larger sample before changing distribution. The experiment measures real file sizes. It provides no deployment or user-impact evidence.

## Verification boundary

Use the [release commands](OPERATIONS.md#release-checks) in a disposable checkout. `npm ci` and installed Chrome are needed for `npm run render:mission`, which regenerates captures and five ZIPs, runs their own checkers, exercises a keyboard shortcut and checks axe WCAG A/AA, reduced motion, 390 px and a 720 px reflow proxy. After browser exit the service accepts separate HTTP submissions and verifies three successive results and two duplicate inputs. The [continuity browser exercise](../tools/continuity-demo.mjs) covers a restart and replay. The Mac archive passed signature and ZIP checks. A local migration preserved previous record bytes.

The short service exercise ran 90.747 seconds with three revisions and ten attempts. Longer sleep, 24-hour, physical 8/16 GB, manual screen-reader, true browser zoom and first-time participant studies are pending. The [openness gate](OPENNESS.md) remains blocked. No new dependencies were added.
