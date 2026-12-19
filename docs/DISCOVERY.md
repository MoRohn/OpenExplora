# When a better score costs more boxes

[Read the packing study](../examples/packing-boundary.html) · [Inspect the paired counts](../examples/packing-boundary.csv) · [Download the evidence](../examples/packing-boundary.zip) · [First six-item record](../examples/initial-packing.json)

**A three-item limit made greedy packing look perfect in a group of 5,341 seven-item lists. It saved zero boxes.** The limit raised the minimum possible box count. The greedy method used *more* boxes on 5,180 lists, and the same number on 161. All 76 apparent fixes occurred among those 161. This [absolute cost audit](box-count.json) came after the prediction. It is an exploratory explanation of the result.

## How the question arose

In the [original OpenExplora experiment log](measurements.json), a randomized search at 8 kg found a failure in 3 of 100 trials without a binding item limit and 70 of 100 with a three-item cap. Each trial considered 100 lists. The summary stopped at whether a search found *any* failure. It left open which lists were vulnerable. A greedy failure means first-fit decreasing used more boxes than the exact optimum under the **same** rules.

The discovery run compared this log with a synthetic street-temperature survey. Shaded streets looked warmer overall and cooler within each time band. The transferable idea was to compare outcomes inside conditions. No temperature measurement entered a packing calculation.

1. **Develop.** Recompute six-item comparisons at the logged capacities of 7, 8 and 9 kg. Search four item limits across six views of the data, including the pooled view. The 24 candidates and rejected matches are in steps 1 and 2. Require a stable sign. Rank by the smallest signed rate separation multiplied by the square root of coverage, doubling the score for a consistent reversal against the aggregate.
2. **Commit.** The first [local record](../examples/initial-packing.json) saved its prediction at 00:39:20 UTC on December 19, 2026. At each of 13, 14 and 15 kg, a three-item limit would increase greedy failures for six items weighing at most twice the box capacity, with a greater increase inside that band than outside. A tie or a missed comparison in a single block would defeat the claim.
3. **Try to break it.** The prediction held in all three blocks. At 13 kg it failed on both neighboring lengths. Five items gave a tie. Seven reversed direction.
4. **Revise once.** The [follow-up package](../examples/packing-boundary.zip) reproduces the six-item result and the exploratory boundary. Its second commitment, at 00:40:05 UTC, predicted fewer failures inside the same band for seven items at 14 and 15 kg. Those two seven-item blocks were generated after this commitment. Both signs and both inside-versus-outside contrasts held. The repeated six-item comparison supplies no additional independent evidence.

| Lists inside the weight band | Unrestricted failures | Three-item limit | Outside the band, unrestricted → capped |
| --- | ---: | ---: | ---: |
| Six items, 13–15 kg | 87 / 6,344 | 1,421 / 6,344 | 0 → 0 of 76,944 |
| Five items, 13 kg, exploratory | 0 / 1,184 | 0 / 1,184 | 0 → 0 of 5,003 |
| Seven items, 13 kg, exploratory | 15 / 1,402 | 0 / 1,402 | 46 → 442 of 48,985 |
| Seven items, 14–15 kg | 76 / 5,341 | 0 / 5,341 | 191 → 1,713 of 186,371 |

Each descending multiset of positive integer weights up to capacity appears once. Lists sharing a common factor with capacity are excluded to avoid repeating a scaled instance. The checker uses another generator, residual-capacity placement, independent band and scale filters and exact-cover dynamic programming. The search uses recursive set partitions. Counts are exact for these finite domains. No p-values, order frequencies, warehouse savings or general optimality follow. At seven items the cap forces at least three boxes even when two could hold the weight.

## A separate calibration

[Read the timing study](../examples/cadence.html) · [Inspect detections](../examples/cadence.csv) · [Download the evidence](../examples/cadence.zip)

At zero drift, fixed timing covered only 10 of 60 starts. Before generating the two drift results, the planner predicted that moving the offset by one slot per minute would cover 30 starts at −1 and 10 at +1. Both predictions held. The wheel note suggested looking at relative phase. The same prediction followed directly from the clock rules.

| Offset in each minute | −1 | 0 | +1 | Minimum |
| --- | ---: | ---: | ---: | ---: |
| 0 0 0 0 0 0 | 60 | 10 | 60 | 10 |
| 0 1 2 3 4 5 | 30 | 60 | 10 | 10 |
| 0 0 2 4 1 3 | 50 | 50 | 50 | 50 |

After reveal these three drifts became development data. **96 of 7,776** schedules reached 50. Perfect coverage at zero drift requires offsets summing to 15. Subtract the six minute indices and the sum becomes zero. Wrapping modulo six adds multiples of six, so the differences cannot sum to 15 as required for perfect +1 coverage. Scores increase by ten. Every schedule has 60 total hits per drift, which hides the difference in distinct starts. The winning schedule's minimum fell to 30 at drifts ±2 and 40 in one irregular scenario.

The evaluator separately simulates every starting position forward and checks the best score and number of ties at four clock widths. Reference answers live in tests and evaluations outside the planner. The developers had the calibration answer. This is a synthetic implementation check.

## What did the analogy add?

The [comparison log](discovery-results.json) uses identical source hashes and a 60-second allowance per arm with model calls disabled. Wall time is the sum of worker steps in one run on an M4 Pro with 48 GB. Arms stop when finished. Verification time is separate.

| Method | Timing claims supported | Packing claims supported | Timing / packing worker ms |
| --- | ---: | ---: | ---: |
| Existing deep research | 0, unresolved | 0, unresolved | 146 / 140 |
| Direct, pooled | 1 / 1 | 1 / 1 | 262 / 732 |
| Rotated source partner | 1 / 1 | 1 / 1 | 266 / 729 |
| Matched relationships | 1 / 1 | 2 / 2 | 260 / 1,821 |
| Direct with the full test menu | 1 / 1 | 2 / 2 | 263 / 1,818 |

The old register-linking method had no applicable register. The pooled planner made a less precise packing forecast. **Giving the direct planner the same tests recovered every matched prediction.** The analogy helped choose a method under the narrower search. These runs establish no unique predictive advantage or systematic improvement.

- Four distinct frozen claims across arms, counting the pooled claim. Three in the full run, all supported within scope, zero rejected. Both attempts to extend the six-item direction at 13 kg failed. Two baseline questions remained unresolved. Full-run cost was 260 ms per timing claim and 910.5 ms per packing claim.
- No missed optima in four timing controls, no false matches on three irrelevant wheel notes or two invalid transfer pairs, and zero novelty claims on the one known calibration. These are engineered controls. They do not estimate a scientific false-discovery rate.
- Local method qualification found the subgroup contrast in 3/3 additional capacity blocks at 10–12 kg. The pooled control selected no subgroup in 3/3. These capacities appeared in older aggregate benchmarks. This is a transfer check, not an independent replication. **Test method for reuse** saves the source pointer and limits for 30 days. **Look for a tested method** previews the source. **Forget method** removes the suggestion. Only the original reviewed observation can be added to a new plan.

## Reproduce and challenge

Choose either **Discovery** example under **All examples**. Select **Explore**, inspect the snapshots and start. Select a result cell for evidence. **Fork** lets you change the match policy, remove the distant source or edit the clock. The first line `Cadence 6 × 10` means six minutes, six slots per block and ten reads per minute. Use widths 3–6 and 1–12 reads. `Packing 6` accepts the example log schema with three or four development capacities from 6–12 kg. These are two bounded experiment families. The matcher recognizes controlled wheel descriptions and checked two-group reversals. It does not infer arbitrary mechanisms from unrestricted text or images.

```sh
npm test
npm run eval:discovery
node evals/box-count.mjs
npm run verify -- examples/initial-packing.json
```

Evaluation commands update their corresponding JSON reports. See [package verification](RECORDS.md) before opening a downloaded checker. The ZIPs include dated plans, raw observations, controls, decision history and editable editions. The original runs used local revision labels `prospective` and `prospective-followup`. The checker ships the later reviewed code and reproduces those records. A local hash is neither public preregistration nor proof of authorship.

The queue saves the plan before starting the evaluator. The forecast subprocess can read only its two modules and the supplied development input. The revision receives the retired boundary measurements and its earlier decision. Generated discovery summaries stay out of the private evidence index. Prior runs remain visible in the Library. Public runs require consent and cannot recall private methods. A repeat warning covers the same design family within the archive. It cannot detect prior exposure outside the archive.

The optional [local model trial](discovery-model.json) used SmolLM3 to select three rival explanations from a bounded menu. The exact planner chooses and checks the measurable tests. Early free-text attempts produced truncated proposals. The constrained trial completed six calls across three sessions, taking 1.68–1.71 seconds for the first prompt and 0.70–0.71 seconds for the second. The prompts differ, so this is not a speed comparison. To repeat, set `OE_DISCOVERY_MODELS` to the directory containing the pinned GGUF and `OE_LLAMA_SERVER` to the local executable, then run `node evals/discovery-model.mjs`.

The installed Mac app completed both studies and exported packages. Replay with a 32 MiB JavaScript old-space limit took 0.09 seconds for timing and 1.72 seconds for packing. Peak resident sizes were about 63 and 77 MiB respectively. This excludes model inference and does not certify a physical 16 GB configuration.

## Originality and prior work

Offline runs record the terms and matches in the reviewed extracts. During implementation on December 18, 2026 (New York), a separate web search covered stroboscopic sampling, phase aliasing, first-fit decreasing anomalies, cardinality-constrained packing and six-item counterexamples. A second pass used CCBP, three-item limits and related terminology. [TU Delft's sampling chapter](https://mude.citg.tudelft.nl/book/2024/signal/sampling.html) describes the wheel effect. [Anomalous behavior in bin packing algorithms](https://www.sciencedirect.com/science/article/pii/0166218X88900698) discusses related non-monotonic behavior. [Hutton's integer packing notes](https://www.eecg.toronto.edu/~mdhutton/papers/binpack.pdf) cover first-fit decreasing counterexamples. Those leads support familiar mechanisms. Publisher coverage was partial. No exhaustive patent, implementation or citation search was performed. The specific comparison remains **awaiting external review**.
