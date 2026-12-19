# Local exploration and learning on Apple silicon

[Muse Glimmer 1.5 30B](https://dev.meta.ai/docs/muse-glimmer/muse-inference) leads model review in the Studio. It works within a reviewed question, its evidence and an automatic compute budget. Local tools run the computation. The [record checker](../engine/record.mjs) replays the work. The result remains inspectable even when the model is unavailable.

| Task | Glimmer’s role | What decides the result |
| --- | --- | --- |
| Start an Exploration | Propose a hypothesis and challenge. For ambiguous two-group tables, choose between a numerical comparison and an evidence review. | Studio routes by question and source structure. The service limits model choices to supported operations and preserves the automatic route if model review fails. |
| Read a dated observation | Extract a signed value or identify a gap. | The complete submitted lines must agree on field, unit and governing date. Ambiguity blocks the value. |
| Compare explanations | Choose rival mechanisms, simpler explanations and possible artifacts from a bounded menu. | The prediction and its test use separate inputs. |
| Review a new procedure | Challenge a proposed objective, units or missing conditions before seeing reserved outcomes. | Typed operations, feasibility constraints and a separate checker. |
| Review sources | Trace the direction of change, reconcile corrections and cite sources. A measurement helper can flag a comparison. | Register coverage, arithmetic and traceable citations. Unsupported causation fails review. |
| Inspect a visual | Choose which region to inspect first. A plot helper can trigger a second reading. | Separate scans of both halves check upper edges, missing marks and close calls. |
| Learn from a run | Supply a first observation. Learn which reading strategy works better from subsequent verification. | The model cannot score its own answer or change the verifier, permissions, budget or release rules. |

This is collaboration at the application level. Glimmer remains a single frozen model. Small MLX networks have separate parameters and lifecycles. They can flag a disagreement for Glimmer to reconsider. They cannot approve a conclusion. The procedure engine, source graph, scheduler, OCR, deterministic checks and exports remain separate from model training.

Two more trainable specialists handle value and direction in [rolling forecasts](FORECASTS.md). These portable policies use public observations, run on the CPU and stay fixed during each Exploration. The plot and measurement results below cover the original synthetic kit only.

A [six-hour forecast trial](ADAPTATION.md) separately tracks the past performance of nine approaches. It resets at the beginning of each series. With private learning enabled, a second experiment learns how much to change the weights after each miss. This experiment transfers its accepted rules only to later private training windows.

## Install and run

The [Standard Mac edition](PRODUCT.md) contains Glimmer, its runtime and 17,948,662,528 bytes of model data. It targets Apple silicon and macOS 26.2 or later. Lite uses Gemma for text proposals and keeps Glimmer training disabled. OpenExplora checks for at least 24 GiB of memory. Only the 48 GiB M4 Pro configuration was exercised here. Leave additional headroom for the OS and foreground apps. Smaller machines can run the portable calculations without installing Glimmer.

In the [core developer build](OPERATIONS.md#apple-silicon), choose **Local only → Download or resume**. The integrated setup fetches [uv](https://docs.astral.sh/uv/) and managed Python after consent. Manual setup below assumes both Python 3 and uv. In a source checkout the Web UI installs under `.data/muse`. To use a single existing Mac installation with a source checkout, set the path below. Use a dedicated directory controlled by your own account. The service runs programs installed there.

```sh
export OE_MUSE_HOME="$HOME/Library/Application Support/OpenExplora/muse"
/usr/bin/python3 learning/install.py "$OE_MUSE_HOME"
npm start
```

The installer uses managed Python 3.12.16 and a [hash-locked environment](../learning/requirements.lock). The [pinned Metal INT4 export](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/tree/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9/metal-int4-text-vision) includes the vision encoder and a separate position embedding. Keep both files together. The text-only default download for this runtime would leave images unsupported. The app uses neither a user-selected model alias nor another server already running on the Mac.

The [bridge](../learning/bridge.py) checks both digests, runtime version, serving template and tokenizer hashes on cold load, starts one local ExecuTorch worker with a 16,384-token context and DFlash, and uses the package’s in-process chat interface. The app sends requests through a private pipe. No reasoning transcript is stored. Greedy generation, low reasoning effort and disabled prefix caching bound the cost. The upstream template can change with the date and device arithmetic can vary. Recorded first readings are preserved for reproducible adapter training. The worker exits after 90 seconds of inactivity.

See the [Mac measurements, request policy and rollback steps](GLIMMER.md) and [distribution review](OPENNESS.md#distribution-and-model-use).

When Glimmer is installed and the question needs text review, **Let Glimmer lead** is on by default for **Deep dive** and **Keep exploring**. You can also switch it on for a **Quick check**. Turning that option off skips automatic text review. Citation-retention and mandatory handling checks skip the model automatically. **Skip AI review** cancels the active review and keeps the independent check. A separate **Local learning** panel controls plot review. A result can report an unavailable review if the worker is occupied, fails validation or runs out of time. The public demo does not start the model or train.

For a visual test choose **Add sources**, supply an image or two sampled video frames and inspect the crop. Use dark marks on a light background with a common vertical scale. Exclude axes, labels, grids and unrelated objects. The checker and plot helper use a 128 × 128 luminance plane. For a larger still image, optional colour review sends a 384 × 384 RGB rendering of the same region to the local worker. The archive retains the luminance plane and a digest of the colour rendering. Video uses two sampled frames only. Each half must have at least eight pixels darker than 96. Differences below four rows are inconclusive. This is a position comparison. It cannot establish what a plot represents or infer motion from a full video.

## What changes after verification

**Local only → Local learning → Enable private learning** allows the scheduler to use completed original private Explorations. Check individual results under **What this Exploration taught OpenExplora**. The local SQLite ledger records an input fingerprint, action sequence, model identity and disposition. Imported packages, derived runs and public entries cannot train. Incomplete or unsupported results remain pending, audit records or evidence. Duplicate detection covers identical source sets and re-ordered numeric group inputs. Partially overlapping sources and semantic duplicates require review.

- **Evidence** stays in the archive with provenance. Existing corrections and method qualification remain separate from neural updates.
- **Research trials** can use complete reviewed register gaps as negative cases when the evidence is original, permissioned and independently checked. The policy must protect each solvable case and beat the existing reader. A separate ranker uses checked source links. Both run in shadow. Neither can suppress a source in the actual search.
- **Reading strategy** uses a two-action upper-confidence-bound policy. It tries direct reading and a coverage-first instruction. A supported research run earns one point only when its first answer has the checked direction, required references and no causal overclaim. Owner exclusions withdraw that feedback. This adjusts instructions without editing Glimmer’s weights.
- **Observation helpers** train after four distinct usable plots or four measured pairs. Each window takes up to twelve records of one kind. Matched comparisons supply a pooled pair only. Corrected research supplies observed means only when a supported comparison exists. The worker verifies the original record again before using it.
- **Training strategy** chooses between two supervised steps followed by four reinforcement steps and six reinforcement steps with extra error replay. It explores both, then uses measured change on private probes and an exploration bonus. It retains up to twelve training replays and 24 probes. Probe examples never enter the optimizer. A non-regressing candidate can seed the next private experiment. No private weights enter the active app or the open kit.

Use **Pause private learning** to interrupt a window. Enabling resumes from the last atomic optimizer checkpoint. **Exclude from private learning** prevents reuse of the same source fingerprint and invalidates dependent private windows, including descendants that used the controller state. Deleting an Exploration also retracts its dependent training files. Backups, exported copies and earlier independent runs are separate. The local archive and private candidates are plaintext. Protect them with the same controls as the source material.

**Use plot helper** and **Use measurement helper** are independent experiments with the original synthetic weights. Switch back to Glimmer alone for either task. **Restore baseline** returns plots to the pixel scan and disables measurement help. A corrupt helper fails integrity checks and cannot silently replace Glimmer. Removing the pinned base leaves the research archive intact.

## Model card and recipe

The [open kit](../learning/open/manifest.json) contains two small safetensors files, public synthetic observations and lineage. Each helper adds a low-rank correction to a three-action categorical prior derived from Glimmer’s answer. The runtime provides final choices. One-hot values in plot records encode the selected action, without calibrated confidence or access to Glimmer’s token probabilities. The plot assistant uses coarse occupancy strips and left/right contrasts. The measurement assistant uses normalized values and contrast features. The choices are first, second and abstain or equal.

Supervised updates minimize cross-entropy. Reinforcement updates resample actions from the current helper, score them against checked labels, normalize rewards within a group, skip zero-variance groups and apply a clipped likelihood ratio objective. Gradients affect only the helper. The [training code](../learning/policy.py) records choices, rewards, skipped groups, update norms and distribution drift. This is a single-action adaptation of group-relative training. It does not run [Meta’s full-parameter TitanRL recipes](https://dev.meta.ai/docs/muse-glimmer/post-training), which budget about 60 GB for weights, 60 GB for gradients and 240 GB for Adam state before activations across a training group.

The public [contract](../learning/contract.json) fixes seeds, splits and budgets. Bars, blocks and pins form three successive development windows. Qualification uses new seeds. Transfer uses peaks and dots after model selection. Windows retain a parent when qualification regresses. The [plot report](learning/plots.json) includes a deliberately degraded candidate. Measurement examples use signed decimal pairs and swapped order. The scripts generate examples locally. The two source distributions are narrow and visible. Repeating generator families does not establish statistical independence.

## Reproduce on one Mac

Run from the repository root after setup. Use a fresh output folder each time. The private scheduler is separate and never invokes packaging.

```sh
export OE_MUSE_HOME="$HOME/Library/Application Support/OpenExplora/muse"
py="$OE_MUSE_HOME/env/bin/python"
base="$OE_MUSE_HOME/$(node -p "require('./learning/bases.json').revision")"
mkdir -p .work
out=$(mktemp -d .work/glimmer.XXXXXX)
"$py" -B learning/bench.py "$base" "$out"
"$py" -B learning/measure.py "$base" "$out"
"$py" -B learning/package.py "$out" "$out/open"
"$py" -B learning/check.py
"$py" -B learning/retention.py "$out/retention.json"
"$py" -B learning/challenge.py "$base" "$out/boundaries.json"
OE_TEST_READER=1 node --test tests/resident.test.mjs
node tools/glimmer-review.mjs
npm run eval:models
npm run eval:readers -- assisted
```

The last two commands write new evaluation reports under `docs/learning`. Use a disposable checkout to preserve historical reports. To isolate training from live inference, run the two training commands with `--replay` and a fresh folder. Compare the resulting kit with `diff -r learning/open "$out/open"`. Replay reconstructs the original observations, verifies the base digest and reruns the optimizer. It cannot establish independent model accuracy. `npm run render:learning` needs the development dependencies, Chrome and FFmpeg. Set `APP_RESOURCES` to the built application’s `Contents/Resources` directory to test the packaged service against an empty temporary archive.

## What the Mac mini actually did

The [live run](learning/plots.json) took 608.09 seconds. It issued 122 distinct Glimmer calls for 138 scored presentations. Only identical synthetic controls were reused. The first reading, including cold start and digest checks, took 17.27 seconds. Across later presentations the median was 4.72 seconds and the 95th percentile was 6.30 seconds. The benchmark’s Python RSS and MLX allocator fields exclude the separate inference worker. During [44 ten-second samples](learning/resources.json), the largest combined RSS observed was 19.28 GiB. System swap use was flat at 534.44 MiB over that sampled interval.

| Observation policy | Transfer choices correct out of 30 | Interpretation |
| --- | ---: | --- |
| Frozen Glimmer | 30 | 20 resolved comparisons and 10 justified abstentions |
| Supervised helper, seeds 17 and 41 | 30, 30 | Tied the first reading |
| Reinforcement alone, seeds 17 and 41 | 28, 25 | Two regressions |
| Fixed supervised and reinforcement schedule | 30, 30 | No gain over supervised training |
| Selective replay, same two seeds | 30, 30 | No evidence of a better learning process |
| Selected rank-two helper | 30 | Won a qualification tie on smaller rank. No change to the 30 first choices |

The [first](learning/17-selective-2-12-1.safetensors.json), [second](learning/17-selective-2-12-2.safetensors.json) and [third](learning/17-selective-2-12-3.safetensors.json) update traces come from an identical replay of the saved synthetic readings. The helper file matched the live run byte for byte. The original run retained per-step traces for the main arms only. The harness now preserves the rank sweep too. All 27 qualification cases stayed correct. A reversed-vote control scored 0/9 and was discarded. The Brier field measures the helper’s three-way distribution relative to a softmax over the categorical prior. It does not measure Glimmer’s calibration.

Flipping left and right reversed the appropriate answer. Extra decoration and misleading captions left all six control choices correct in each condition. Removing the image, including an OCR-only condition, produced abstentions. These missing-image controls repeat the same input. The test establishes sensitivity to evidence on these specific shapes. It supplies only two transfer families, with related examples within each family. A family-level confidence interval and a meaningful minimum detectable effect for real problems are unavailable.

### Can Glimmer trace a correction through the sources?

The seven [synthetic source cases](../evals/research-set.mjs) include a correction that reverses a claim, a missing link, a legitimate zero and conflicting records. The scorer requires the right direction or abstention, no causal overclaim and every independently listed reference. The application can accept a narrower chain than the evaluation requires. `npm run eval:deep` scores the recorded attempts independently.

| Local reading | Correct direction | All required sources | Fully supported |
| --- | ---: | ---: | ---: |
| [Direct](learning/all.json), first | 5/7 | 1/7 | 1/7 |
| Direct, after allowed revisions | 5/7 | 2/7 | 2/7 |
| [Assisted](learning/assisted.json), first | 7/7 | 7/7 | 7/7 |

The assisted run combined the existing qualified coverage-link rule, a coverage-first instruction with a map of the documents actually retrieved, and the small measurement helper on five applicable pairs. No reference answers entered the model prompt. Glimmer resolved the five supported comparisons and withheld a direction on the other two. Recorded time was 113.22 seconds for the assisted calls and 153.02 seconds for the direct calls including revisions. The direct run had warm weights after planning trials. The assisted run started cold. These are observations on a visible development set, with several changes at once. They cannot isolate a training effect, justify a speed claim or establish a new default.

A separate packaged-service test enabled the measurement helper without the coverage-first instruction. The initial answer still missed references, earned zero credit and moved the next choice to the coverage strategy. Run `node tools/glimmer-review.mjs` to exercise this path against a fresh, isolated archive.

### Where collaboration failed

A follow-up [boundary test](learning/boundaries.json) used twelve rounded marks or missing marks. Glimmer’s first answers satisfied the four-pixel tolerance on 8/12 cases. The plot helper got 7/12. On one widely separated pair the helper asked for more evidence, Glimmer reconsidered and kept the correct side. Final model choices reached 8/12. Both missed all four near-ties. The independent [pixel checker](../engine/figure.mjs) enforces the threshold. A regression test replays each incorrect proposal against marks with the same upper edges and requires all four to finish as inconclusive.

This exposed test is a diagnostic. Neither network was fitted on its outcomes. Future work should give the assistant observations around the tolerance boundary and reserve different layouts and source families for independent scoring.

## What improved and what regressed

**Helper weights.** Both trained files reproduced byte for byte in a fresh Python environment installed offline from a local cache. Replay used the published synthetic choices with a temporary home directory and no Exploration archive. The measurement experiment trained on 18 signed decimal pairs. Frozen, supervised, reinforcement-only and combined choices all got [9/9 held-out comparisons](../learning/open/measurement.json) right. This verifies fitting, loading and reproducibility. It leaves the incremental benefit of reinforcement unproven.

**Adaptive training.** [Four archive-free trials](learning/retention.json) replayed matched Glimmer observations through the private worker. Each trial ran three windows. Two fixed and two adaptive runs produced identical scores of 14/15 on peaks and 13/15 on dots. The fixed controller lost one probe in its second window. The adaptive controller lost two. Both rejected those candidates. The remaining 27/30 transfer performance is lower than frozen Glimmer. Each policy reproduced its checkpoint sequence in the repeat. These windows keep a rolling training buffer and a separate set of probes, so their results should be compared to one another. They use a different update budget from the public helper sweep.

**Control and recovery.** The [integration tests](../tests/learning.test.mjs) exercise withdrawal, imported and public exclusions, source-chain rewards, mixed input isolation and replay. [Weight tests](../tests/open-weights.test.mjs) damage the plot file in an isolated copy and verify the measurement helper remains active after rollback and another launch. The [checkpoint test](../learning/check.py) interrupts the optimizer after step three, resumes, compares digests and verifies that feedback changed the next training schedule.

### Packaged application

The [browser test](../tools/learning-demo.mjs) used the installed app’s Node executable and resources with a new temporary archive and the clean local Glimmer environment. It compared [Glimmer alone](renders/learning/base.png) with the [plot helper enabled](renders/learning/trained.png). Four distinct synthetic private plots triggered a six-step update. Three entered training. The previously correct fourth choice became wrong, so the [learning panel](renders/learning/ledger.png) showed a rejection. The update took 492 ms using recorded Glimmer votes. A foreground request completed in 101 ms during this exercise. There is no paired idle latency estimate. A [cold restart](renders/learning/restart.png) retained the requested public helper, and rollback restored the independent scan. The first video test exposed an undrawn frame at time zero. Explicit seeking and an empty-frame check fixed it. The complete rerun reproduced both endpoint rows, 72 and 12. The test exercised the packaged service through Chrome. It does not cover a day-long run, physical memory pressure, sleep and wake, or every native menu action.

## Release decision

The software and synthetic weights are available for inspection and controlled trials. Promotion remains blocked pending independent, permissioned evidence with unfamiliar layouts, sources and later outcomes. An external evaluator must choose sealed cases after the design is frozen. Report family-level uncertainty and verified outcomes per hour at a matched resource budget. The public fixtures alone cannot demonstrate broad transfer, superior reasoning, sustained recursive improvement or state-of-the-art performance.
