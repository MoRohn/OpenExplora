# When a new Exploration changes an earlier answer

[First answer](renders/mission/continuity-first.png) · [Corrected answer](renders/mission/continuity-return.png) · [Phone view](renders/mission/continuity-phone.png) · [Offline report](../examples/mission-continuity.html) · [Evidence package](../examples/mission-continuity.zip)

The unit of ongoing work is a question. The unit of verification is one finite run. In the line-times example, a person can leave the question open, explore workload allocation and return to a comparison that was impossible on the first visit.

## Connections without a collection tag

The [local evidence index](../engine/network.mjs) ranks up to 24 neighboring records by source keys, identifiers, shared terms and comparable tests. It displays up to six connections per question. [Comparison rules](../engine/connections.mjs) scan bounded excerpts and simple numeric columns. A transcript can challenge a scanned statement. A missing observation can arrive in a different kind of Exploration. A verified reversal can trigger a within-group test on another table. Cross-field analogies suggest tests and never substantiate the other field’s conclusions.

A single eligible source can trigger a checked successor for a standing evidence review or table. An untagged measurement table needs identical, unique key sets and a matching heading plus a shared collection identifier or distinctive keys. Generic row numbers are insufficient. An inferred match is a hypothesis about identity. Check the population and time period. Competing matches and further revisions to an inferred join need review. Use explicit editions below for ongoing corrections. This is bounded lexical and structural matching. It can miss paraphrases, confuse names or overlook distant neighbors. [Tests and known limits](MISSION.md).

## Before and after

The [reviewed version](https://github.com/MoRohn/OpenExplora/tree/d3eac26681bae1aea5bd299cb2d434b86970de0c) and [starting checkout](https://github.com/MoRohn/OpenExplora/tree/744c48bd8a03a1c34e41aed269582958bdb8c98a) both ended a run at its last observation. The latter also had prediction checks, reusable strategies and local register watches. In a baseline replay, the times and loads ended as separate results. The second table alone could not answer the question and the first run stayed unchanged.

Now a standing question can accept a verified successor without needing a fork. **Library → Since your last visit** distinguishes the running service, sleeping questions and completed results. Open a result to see earlier revisions, matching evidence, method examples and excluded collections. A fork still starts a separate line of work.

| Revision | Input available | Overall A − B | Heavy | Light | Decision |
| --- | --- | ---: | ---: | ---: | --- |
| 1 | Eight times | +1 | Unknown | Unknown | Look for differences in the job mix. |
| 2 | Eight loads in another order | +1 | −2 | −2 | A averages less time in both categories. |
| 3 | B1 corrected from 10 to 7 | +1.75 | +1 | −2 | Retire the blanket reversal. The direction depends on load. |

A has three heavy jobs and B has one. With the corrected value, the heavy comparison rests on a single B observation. Check another period with comparable assignments before generalizing. None of the three comparisons can establish cause.

## What qualifies as evidence

Review the table metadata in **Connect records across Explorations**. Each measurement Exploration starts with one plain, unquoted CSV extract. The locator encodes the source role and the collection. For example, these three extracts belong together.

```text
OE1|measure|Shift 42|North mill|2026-06-01 to 2026-06-07|Work orders|Minutes|1
OE1|condition|Shift 42|North mill|2026-06-01 to 2026-06-07|Work orders|Minutes|1
OE1|patch|Shift 42|North mill|2026-06-01 to 2026-06-07|Work orders|Minutes|2
```

- Supply key, group and measurement columns for the first role. The measurement heading must equal the declared unit. Supply key and condition for the second, or key and replacement measurement for the third.
- Batch, facility, period, namespace, key heading and unit must agree. Keys must be unique and coverage exact. A condition table must contain both groups in each of 2–10 categories. A patch can name a subset of existing keys. No conversion, dropped rows or implicit many-to-many joins.
- A complete edition can supersede an older table. Apply patches in consecutive edition order. A missing or ambiguous edition blocks the update. Use a higher full edition to resolve competing copies. A malformed initial join can still yield an unresolved pooled answer.
- Each extract has at most 500 rows and 30,000 characters. A recipe uses up to ten inputs and two earlier method examples. Narrow collections with more than 64 distinct revisions. Review identifiers and units carefully. Matching metadata cannot establish real-world identity, rights or measurement accuracy.
- The first result records a rival, scope and scoring rule before the missing condition arrives. If the condition already exists at intake the report calls the test retrospective. The prior street and reef surveys supply a comparison method. Their measurements never enter the line means. A method that produces no incremental benefit is left advisory.
- An independent register path listens for an explicit **Correction** extract naming the dataset and edition. The deep-research operator still has to reconcile the cited rows. A generic reference or an FTS search hit is only a lead.

The archive indexes source text, locators, questions, rules, observations and next tests across the local history, including unsuccessful work. The Library list is capped at 100. Exact collection keys and reverse dependencies drive automatic table updates. Search snippets are navigation. Arbitrary free text, multimedia, new units, ambiguous aliases and unsupported operators require review. No model, embeddings, background network requests or automatic publication are involved.

SQLite retains directive state, immutable completed records, decisions, source and method links, accepted work keys and attempt charges. The queue checks cancellation, leases and input revisions before accepting a follow-up. A correction creates a new calculation for the affected question. It does not rerun unrelated studies. The package preserves its prior input set so the checker can reconstruct the change statement. See [record semantics](RECORDS.md), [migration and recovery](OPERATIONS.md#standing-questions) and [the implementation](../engine/continuity.mjs).

## What improved

[Measured results](continuity-results.json) from a single run per configuration on an Apple M4 Pro with 48 GiB RAM, Node 24.24.0, a 128 MiB parent heap ceiling and 96 MiB worker heap ceilings. Each configuration started from the same 109 completed local records, with a 60-second run allowance and the default 900-second daily allowance. The two relevant methods came before 105 unrelated runs and two incompatible tables. Both were outside the 100 visible results. The queue reopened from disk between scheduling and accepting the second answer.

| Configuration | Question resolved / 1 | Changes / 2 | Earlier methods / 2 | Missed updates / 2 | Join / correction, ms | Worker time, ms | Peak step worker, KiB |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Isolated | 0 | 0 | 0 | 2 | — | 88 | 53,984 |
| Ordinary search | 0 | 0 | 0 | 2 | — | 96 | 53,920 |
| Earlier lookup off | 1 | 2 | 0 | 0 | 224 / 222 | 272 | 53,952 |
| Reactivation off | 0 | 0 | 2 | 2 | — | 91 | 53,936 |
| Method reuse off | 1 | 2 | 0 | 0 | 208 / 204 | 260 | 54,000 |
| Full | 1 | 2 | 2 | 0 | 211 / 233 | 278 | 53,952 |

“Resolved” means a verified conditional comparison. Ordinary search returned ten leads without an automatic test. Earlier lookup off still permits later events to reach the question. The method toggle disables the two cross-topic suggestions. **Reactivation accounts for the gain here.** Reuse of the suggested strategy did not improve the decision. The full system spent 190 ms more worker time than isolated execution. These timings are single observations from an in-process queue, including the database reopen for the join. They do not predict browser or fleet latency. Worker time sums accepted question steps, including final verification. Peak memory covers individual observation workers, excluding the browser, separate verifier and parent. Inference calls were zero. Saved I/O and independent reviewer judgments remain unmeasured.

Across six configurations, duplicate correction, late condition and unrelated input produced 0 extra revisions in 18 opportunities. All four recovered method references across the two configurations using them were correct. Neither incompatible collection entered the calculation. No duplicate committed step was found. The full arm replayed 3/3 revisions, rebuilt the indexes and reproduced the only affected current table and calculation in a fresh Exploration. After the extra reconstruction all 118 records were indexed. Tests additionally cover changed labels, missing and duplicate keys, expired claims, resource loss, cancellation, stale workers, revocation, imported copies, damaged history and a versioned register notice. The public/local checks exercise a separate demo store and reviewed continuation. These finite tests cannot rule out every disclosure or failure.

### A second sequence from experimental logs

Two Explorations used the project's [enumerated packing results](box-count.json). The first received the percentage of lists requiring extra boxes under the constraint, grouped by list length. The second supplied the capacity for each case in reverse order. The six-item rate was 52.26 percentage points lower than the seven-item rate at 14 kg and 54.22 points lower at 15 kg. The equally weighted gap was 53.24 points. This confirms the direction in both tested capacities. It covers four aggregate rows from one study. It is neither an independent replication nor a claim about shipping operations.

## Reproduce

Run from a clean checkout. The evaluation rewrites the timing report. The browser exercise regenerates the screenshots and example files. Use only the generated synthetic prefix with the publishing script.

```sh
npm test
npm run kernel
npm test
mkdir -p .work
prefix=$(mktemp -d .work/continuity.XXXXXX)
OE_SAVE_PREFIX="$prefix/local" node --max-old-space-size=128 evals/continuous.mjs
npm ci
OE_HISTORY="$prefix/local" node tools/continuity-demo.mjs
unzip -p examples/continuity.zip record.json > "$prefix/record.json"
npm run verify -- "$prefix/record.json"
```

The browser check uses installed Chrome, desktop and 390-pixel views, automated accessibility checks, the actual local service, control actions, replay and a fork. It also executes the checker in the newly generated package and compares 18 regenerated outputs. For external packages use only a trusted checkout.

### Remaining hardware checks

The controlled clock advances through 24 hourly reviews without extra worker attempts. A separate 90-second real-time check on the development Mac completed three revisions in ten step attempts with no additional quiet-period attempts. Neither establishes 24 hours of unattended availability. Physical sleep, login approval and 8 GiB and 16 GiB machines remain untested.

1. On each target Mac, use AC power, disable the optional model for the baseline, record available disk, OS and RAM, and run `OE_SOAK_SECONDS=86400 node --max-old-space-size=128 evals/soak.mjs | tee .work/soak.jsonl` from the checkout. Leave the device awake for the elapsed-time trial. Record Activity Monitor memory pressure, process RSS, swap and energy. Inspect the logged poll gap and verify revisions 1, 2 and 3 with stable attempt counts between releases.
2. Separately, use a disposable macOS account and the built app. Start Line times in idle mode. Resume input during work, then leave it inactive for a minute. Close the browser, sleep and wake the Mac. Confirm the last committed step remains readable, work resumes only when eligible, and there are no duplicate results.
3. Pause the question, opt in to **Open at Login**, approve if prompted, sign out and back in. Confirm the service returns and the question stays paused. Supply Workload, resume, then supply the correction. Replay all revisions. Stop the question, quit and reopen. Check that it remains stopped and disable login startup.
