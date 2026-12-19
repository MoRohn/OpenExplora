# When a correction changes the answer

A provisional zero can change a comparison without changing either total. The first period has two readings, 6 and 0. Friday’s amendment excludes the zero, so the mean rises from 3 to 6 for that period. The second period still averages 3. The original tie becomes a 50% decline.

![Studio compares the two calculations and shows the provisional row and the original and amended rules.](roadmap/history.png)

## Try the synthetic case

In the local Studio, ask “How did the mean change in T43?” Supply this CSV and the first rule as two separate reviewed sources.

```csv
Register,As of,Period,Row,kWh,Status
T43,2026-12-15,A,1,6,final
T43,2026-12-15,A,2,0,provisional
T43,2026-12-15,B,1,3,final
T43,2026-12-15,B,2,3,final
```

```text
T43 Edition 1. Include provisional observations. Effective 2026-12-01.
```

Save another local Exploration with just the amendment as its source.

```text
T43 Edition 2. Discard provisional observations. Effective 2026-12-14. Replaces edition 1.
```

Reopen the first result or use **Search Library** with the same question. Expand **What changed?**. Compare both denominators, inspect the original sources, and try **Exclude this source** on the amendment. **Recalculate today** restores all eligible evidence. Temporary exclusions remove one occurrence. Another authorized copy can still supply the same rule. Permanent removal, withdrawal and archive search exclusion have different effects. A saved export always represents its submitted extracts.

**As known then** uses the saved Exploration’s acquisition time. From Library search the anchor is the earliest eligible table for the requested date. Use “T43 as of 2026-12-15 as known on 2026-12-18” for an explicit cutoff at the end of a UTC day. A weekday resolves only to a unique matching recorded day. In the test harness the two sources arrive on different days. Entering both today does not backdate either one.

## What the system checks

- Use one uppercase identifier, one effective date for the comparison, one unit, two periods in order of first appearance, distinct row IDs within each period and 2–180 finite readings. Status is final or provisional. The two policy formats above accept Include, Discard or Exclude. An optional “until YYYY-MM-DD” before the period gives an exclusive end. Only a complete, matching edition with explicit replacement can supersede another. Unstructured corrections need review. A publish date in the locator is separate from availability.
- The private Library links an indexed content version to each local occurrence. A handle reopens an authorized original after checking eligibility and content. The edition view groups eligible occurrences before selecting evidence. Use a locator segment such as `|origin=desk` to declare provenance. A declared origin is not proof of independence. Generated summaries, computations, imports and derived chains cannot supply governing rules. Revocation can reduce the evidence available for historical replay.
- One compatible measurement set and one applicable policy suffice when the remaining evidence agrees. The decision records alternative handles for each role, a compact proof, contrary evidence and superseded versions. Incompatible tables block the calculation. Missing or contradictory rules produce both conditional answers. The application keeps historical editions visible and separates them from current evidence.
- The queue tracks pending editions and invalidates affected register memberships inside its SQLite transaction. Live reads recompute from eligible originals. Other scopes retain their materialized dependencies. Historical answers remain separate from current ones. This is a register-specific path. General linked search still has separate span indexes, cache invalidation and [planner limits](MEMORY.md).
- The research reader records the required roles, covered spans, omissions, source snapshot, arithmetic receipt and a digest of the base request. Packed text and citations are checked before accepting a reading. The existing inference path measures rendered text requests. Register arithmetic itself uses no model calls. A model-generated summary cannot change the inclusion rule.
- With private learning enabled, idle consolidation evaluates inspection order after four distinct logged snapshots. It holds back whole register IDs, records missing prerequisites and cost, and expires the shadow report after seven days. Its cost proxy counts inspected headers. Every applicable edition still gets checked. A trial cannot promote itself. Rollback clears local trial state.

## Local results on 19 December 2026

The [companion-equivalent checks](../evals/roadmap/probe.mjs) were reconstructed from the roadmap. The companion file was unavailable. The working checkout already preserved both short passages. It passed [7 of 10](roadmap/before.json) before the search change and [10 of 10](roadmap/probe.json) after it. With 1,000 mirrors the p95 for both versions and their attribution handles was 0.89 ms over 21 in-memory searches. The [original seven-case test](../evals/integrated/OpenExplora_Evidence_Probe.mjs) also passed, including the 180-row case.

The [15 history checks](roadmap/history.json) cover an amendment interrupted before completion, 100 syndicated copies, five generated replays, a cold reopen, two knowledge dates, another scope, removal, restoration and conflict. The [packaged Studio check](roadmap/native.json) used a disposable profile, Chrome on loopback, a restart and three denied public requests. [Bundle hashes](roadmap/release.json) identify the ad hoc signed build.

The [paired experiment](roadmap/pairs.json) varies six units and six changes. The version-aware path got **36/36 pairs** right. Plain lexical retrieval followed by the same calculator got **32/36**. The version-aware path had zero cross-scope or superseded entries in the tested current shortlists. Median and p95 lookup times were 0.53 and 0.87 ms versus 0.94 and 1.19 ms. The 9.67-second run included admission, replay and SQLite reopens on an M4 Pro with 48 GiB. The parent process peaked at 94,688 KiB. Archive files grew by 831,832 bytes. Reported system swap was unchanged at the endpoints.

These synthetic variants share one contract. They establish a regression check. Timing includes different work per lookup, in a fixed order, and excludes Glimmer. No reader accuracy gain, sustained throughput guarantee, unseen-domain promotion, external memory benchmark result or independent human review is established. The 24-hour observation remains stopped.

## Public conversation retrieval

The [retrieval comparison](roadmap/external.json) scores one point when the first ten retrieved items include every annotated reference. The same input text and query go to each arm. It uses answer-bearing sessions on [LongMemEval-S](https://huggingface.co/datasets/xiaowu0162/longmemeval) and referenced dialogue turns on [LoCoMo](https://github.com/snap-research/locomo). Abstention items, adversarial questions and examples without resolvable evidence are outside this metric. We supplied just the dialogue text, speaker roles and, for LongMemEval, session dates. Histories are isolated. References are checked after ranking. This is a retrieval diagnostic with no generative reader.

| Approach | LongMemEval-S, 470 questions | LoCoMo, 1,527 questions |
| --- | ---: | ---: |
| Constraint terms and quoted phrases only | 29 | 33 |
| Lexical search with protected query terms | 423 | 727 |
| Library default after the rerun | 423 | 727 |
| Extra typed-term ranking boost | 422 | 726 |
| Lexical and hashed-vector fusion | 295 | 490 |
| Fixed feature reranking after fusion | 423 | 743 |

The [initial register comparison](roadmap/pairs-boost.json) got 36/36 with a typed-term boost. That same boost lost one complete set on each conversation corpus. We kept exact register matching on the structured route and turned the additional boost off in general Library recall. The final comparison reuses the test material after that decision. It is a regression check. The optional reranker remains experimental. LoCoMo has only ten conversation clusters. The scripts report paired resampling intervals by conversation or question and retain all negative results.

## Reproduce

Use Node 24.24.0, installed dependencies and the local Rust kernel. The Studio check also needs a separate Mac build and Chrome.

```sh
npm run kernel
npm run eval:roadmap
node --test tests/roadmap.test.mjs
out="$(mktemp -d)"
node evals/roadmap/native.mjs /path/to/OpenExplora.app "$out"
```

The legacy per-occurrence full-text cache is replaced and rebuilt from local records in idle batches. Keep a backup before testing a new version against a working archive. The experiments above used disposable profiles.

To repeat the external comparison, use the same external output folder. The evaluator verifies both input hashes. The checkout contains aggregate results only.

```sh
curl -fLsS https://huggingface.co/datasets/xiaowu0162/longmemeval/resolve/main/longmemeval_s -o "$out/long.json"
curl -fLsS https://raw.githubusercontent.com/snap-research/locomo/main/data/locomo10.json -o "$out/locomo.json"
node evals/roadmap/external.mjs "$out"
```
