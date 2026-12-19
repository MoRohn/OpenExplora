# Deriving a check from unfamiliar data

## First failure and correction

At [a5b5071](https://github.com/MoRohn/OpenExplora/tree/a5b50719f01134cfc5cf5c23a3188697e5219299), the [calibration request](../tests/procedure.test.mjs) went to the table operator. It correctly measured five minutes in each group. It could not tell the operator whether to change the order. The regression failed on that checkout before the new planner was added.

In the [Studio](renders/procedure/review.png), attach this table and the note below as two plain files. Ask “Would grouping jobs by paper help us meet more pickup deadlines? If two schedules meet the same number, finish the whole batch as early as possible.”

```csv
Job,Paper,Minutes,Due
A,X,3,15
B,Y,4,15
C,X,6,36
D,Y,6,35
E,X,6,30
```

> One resource handles one row at a time without interruption. All rows are ready at opening. Times are in minutes from opening. The first load is free. Switching paper takes three minutes. Finishing exactly at the deadline counts. Current practice is the listed order.

The [verified order](../examples/procedure-order.zip) finishes A, B, D, E and C at 3, 10, 16, 25 and 31 minutes. The faster grouped order puts B at minute 22 against a cutoff of 15. Choosing [earliest finish first](renders/procedure/priority.png) changes the score and the solution.

| Change minutes | Listed, late / finish | Best grouped | Best unrestricted |
| ---: | ---: | ---: | ---: |
| 3 | 1 / 37 | 1 / 28 | 0 / 31 |
| 8 | 2 / 57 | 1 / 33 | 1 / 33 |

With **Keep exploring**, a separate local Exploration supplying the same table and a changed measurement can trigger the second calculation. Exact table bytes tie the cases together. No change time produces a collection request. A conflict blocks revision. A fork starts a separate question. In the [range study](../examples/procedure-range.zip), interleaving wins at three through five minutes. At two minutes B then D then A puts A exactly at its deadline of 15. At three that order misses. At six every order misses at least one deadline and grouping matches the shortest tied finish. Inspect the [range](renders/procedure/range.png), completion times and row identities in the package.

## Protocol and trust boundary

| Layer | Reused or changed | Limitation |
| --- | --- | --- |
| [Intake](../web/intake.js) and [planner](../web/design.js) | Scan candidate headers across attachments, preserve extracts, identify a decision, map roles and units and show priorities. | English vocabulary and simple CSV. Confirm the column roles and assumptions. Derived text can lose information. |
| [Existing specialists](../engine/observe.mjs) | Keep the exact solvers. Forecasts, trials and developer-supplied fixtures still support calibration and earlier records. | The original discovery path has a fixed design space. The new route is separate from those demonstrations. |
| [Compiler](../engine/procedure.mjs) | Derive a typed program from the decision. Every node records source, row range, purpose, inputs, result schema, operation bound, invariants, branches and stop behavior. | The operator vocabulary and three families of control flow are developer supplied. The language cannot describe arbitrary experiments. |
| [Independent checks](../engine/judge.mjs) | Compare whole permutations against subset minima, omission results against separate column sums and fitted expressions against a stack interpreter. | These are independent numerical checks. The same person still needs to judge intended meaning and evidence quality. |
| [Queue](../engine/queue.mjs), [record](../engine/record.mjs) and [continuity](../engine/continuity.mjs) | Freeze the program and inputs before testing. Replay from reviewed evidence in bounded workers, preserve prior results and check local lineage. | The seal detects differences, not authorship. Source updates require eligible local inputs. No implicit permission to crawl public sites. |
| [Report](../web/story.js) and [exports](../web/outputs.js) | Bind the decision, evidence, comparison, check and usable artifact to a single revision. | Replaying a procedure cannot establish field effectiveness. |

**Format.** A new procedure uses `openexplora/4`, `problem/2`, `proposal/1` and `procedure/1`. The optional local successor uses `procedure-source/1`. Versions 1–3 retain their original semantics. A reviewer can open `procedure.json` and inspect the program, failed candidates and digest. The checker regenerates the program and compares observations. Imported instructions never run as code. There is no dynamic evaluation or network operation in the expression language.

- **Ordering** binds key, category, duration and cutoff. The compiler selects a transition guard, time update and boundary predicate using tiny examples and counterexamples, then minimizes an ordered pair of scores. Whole seconds, a free initial state, all rows ready and a constant charge per category change are explicit assumptions. Exact search covers 2–7 rows, up to 16 cost points and 52,000 orders total. Larger tasks stop. No approximation is presented as optimal.
- **Paired estimates** require at least three uniquely keyed observations with two common-scale values each. Omit each pair once. If a sign can change, compute a median and identify influential keys. Otherwise count positive differences. A change to one observation selects a different subsequent calculation. [Evidence package](../examples/procedure-pairs.zip).
- **Formula induction** tests up to two binary operations over one to four numerical columns. Arithmetic, minimum and maximum produce a small candidate set. Units use literal dimension labels. The shortest exact match on a development prefix is frozen before checking the final rows. A failure requests new measurements. There is no second attempt on those rows. Ordering, possible answer leakage in predictors, independence and competing formulas require human review. [Evidence package](../examples/procedure-rule.zip).

The local model can suggest one bounded critique from the question, headers and proposed objective. It sees no held-out values. A cold and warm SmolLM3 trial used 113 prompt and 12 completion tokens each and took 1,609 and 254 ms. The generator and checker work without inference. Selected web links still require deliberate user review.

## Provisional evaluation

Run `npm run eval:procedures` with Git history, Node 24.14+, tar and unzip. The [harness](../evals/procedures.mjs) fingerprints runtime files before constructing inputs, checks them afterward and writes [all questions, plans, operation signatures, scores and times](procedure-results.json). Compare the original build, the new engine with the earlier router and the full build. Each has a new store, no archive retrieval and a 60-second allowance per case.

| Case | Earlier / disabled | Full result | Time in ms |
| --- | --- | --- | ---: |
| Known packing proof | Both passed | Existing solver retained | 127 |
| Paired storage sizes | Both routed by a file name to packing | Mean change −439.875 bytes across eight real project files, stable direction | 130 |
| Matched units | Both unresolved | Sign check | 132 |
| One reading altered | Both unresolved | Median and influential key | 128 |
| Recover a numerical rule | Both unresolved | Derived max(North, West) + Offset and confirmed both reserved rows | 147 |
| Missing transition | Both compared group means | Correctly requested a measurement | 67 |
| Different identifiers and measurements | Both compared group means | Earliest no-miss finish at minute 10 | 135 |

Score was 1/7, 1/7 and 7/7 on these **developer-selected** checks. The full arm had six relevant computations, one warranted abstention, no detected false recommendations or execution failures, and no rescues during the run. Peak single-worker usage was 62,192 KiB on the 48 GiB M4 Pro. The original router produced three misleadingly off-target calculations. Formula structure differed from the calibration rule A × B − C. Reordering uses a bounded composition. None of this establishes unrestricted invention or independent transfer.

The [regressions](../tests/procedure.test.mjs) cover switched priorities, renamed columns, mixed units, shuffled files, conflicts, an impossible constraint, missing inputs, resource refusal, altered expressions, correction and restart. For the [browser exercise](../tools/procedure-demo.mjs), install dependencies with `npm ci`, use installed Chrome and run `npm run render:procedures` in a disposable checkout. It attaches files, checks desktop and phone reflow and axe, changes the objective, downloads four packages and reproduces their outputs. Only execute checkers from trusted sources.

Blind cases selected after freeze, an independent structural review and an authorized practitioner's raw case and feasibility judgment remain pending. The provisional inputs and known calibration cannot count toward those gates.
