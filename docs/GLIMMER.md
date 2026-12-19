# What Glimmer contributed

On 19 December 2026, a 48 GiB M4 Pro Mac mini recovered the late correction in a thermometer log on both attempts. The earlier evidence cutoff missed it twice. OpenExplora checked the signed value **−0.27 °C** against line 76, the original +7.2 °C and the dates. This is a synthetic source-reading test. It says nothing about the instrument’s actual accuracy.

[Before setup changes](glimmer/before-settings.png) · [Optional download](glimmer/absent-settings.png) · [Installed credit](glimmer/installed-settings.png) · [Terms and version](glimmer/installed-terms.png) · [Mobile](glimmer/mobile.png) · [Review screen](glimmer/review.png) · [Finding](glimmer/finding.png) · [Review method](glimmer/checked.png)

## Three decisions you can reproduce

1. Paste the [thermometry fixture](../evals/glimmer/locked.mjs) into a private Exploration and use **Deep dive** with local review. The revised packet includes the original and the correction beyond character 2,600. Open **Review method** and inspect the input indices, token counts and validation. Export and replay without a model. Importing twice still refers to the original run.
2. In the [balance control](../evals/glimmer/controls.mjs), both full and compact packets contain the answer. Both independently recover +4.35 kg on line 76 twice. Removing repeated boilerplate reduced input from 1,032 to 292 tokens. Output grew from 72 to 124 tokens. Full calls took 10.61 and 11.18 seconds, compact calls 5.07 and 5.11 seconds. One artificial document, ABBA order, identical 640-token ceiling. [Timing trace](glimmer/controls.jsonl)
3. Ask “Can we reduce text and retain citations?” The deterministic retrieval check uses no model and assigns no AI credit. Mandatory handling checks also skip it. The [Studio test](../evals/glimmer/journey.mjs) checks the actual record. No skipped call counts as an inference improvement.

## What was compared

The review began from [e1640aa](https://github.com/MoRohn/OpenExplora/tree/e1640aad0eb15dca22db4b52c9a0b1c9c47e8b9c). The installed app matched its model pins and bridge. The installed Studio and model controller, the working tree with earlier local features and that Git revision differed. The candidate retains the later Studio studies in cb510ff. The installed app, its service and its archive were left alone. The candidate was ad hoc signed and its own Node binary served a disposable archive. This is a local package check, without installation or notarization.

The [sealed inputs](../evals/glimmer/locked.mjs) and protocol were hashed before tuning. The [paired runner](../evals/glimmer/paired.mjs) verifies the hash and never sends the oracle. Two physical measurements are this Mac’s memory in bytes and the actual vision sidecar size. Six synthetic presentations cover a late signed correction, both orders of an optics revision, conflicting survey logs, missing humidity and a buried seismic period. Seven source families. The author knew the cases. This is evaluator-designed, answer-blind inference with no independent external adjudication.

The experiment holds the model, answer schema, runtime, 640 output tokens, 60-second deadline and full-source validator fixed. It changes evidence assembly only. The earlier generic proposal endpoint used a 2,600-character cut. The old manual Studio suggestion path also sliced individual passages at 300 characters before sending them. That manual path is gone. Earlier ordinary evidence review often saw labels alone. These are controlled comparisons with the old serialization strategy, **not** measured application-wide before-and-after rates. Whole-source reading has its own new contract. No training, adaptive retrieval, specialist, retry or oracle feedback in either arm. Two rounds in opposite order, reversing case order too.

| First attempts | Old cut | Selected lines |
| --- | ---: | ---: |
| Correct, including appropriate gaps | 4/8 twice | 8/8 twice |
| Correct value, unit and governing citation out of 12 answerable | 4 | 12 |
| Correct citations out of citations offered | 4/4 | 12/12 |
| Correct abstentions out of 4 required | 4 | 4 |
| Unnecessary abstentions | 8 | 0 |
| Unsupported assertions / invalid JSON replies / timeouts | 0 / 0 / 0 | 0 / 0 / 0 |
| Partial source JSON packets | 10 | 0 |
| Input / output tokens | 8,604 / 1,778 | 5,010 / 2,016 |
| Warm median / nearest-rank p95 | 8.146 / 14.243 s | 5.514 / 6.450 s |
| Wall time for 16 requests | 130.694 s | 88.899 s |
| Verified resolutions per hour at the required quality | Below floor | **647.9** |

The predeclared floor was 7/8 each round with zero false confident answers. A resolution includes a correct refusal when the sources cannot decide. The rate divides correct first responses by summed warm request time including assembly and checking. It excludes cold start, instrumentation between calls, Studio, exports and subsequent queue work. It is an extrapolation over 89 seconds, not an hour-long load test. The old arm observed 220.4 correct responses per hour but failed the floor. No qualified speed ratio follows. Eight paired wins, eight ties and zero losses. Equally weighting source families gives +42.9 percentage points. Exhaustively resampling those seven families yields a descriptive central 95% range of +14.3 to +85.7 points. Repeats and source ordering are correlated. This range cannot establish transfer to other domains. [Raw counts and timings](glimmer/pairs.jsonl) · [Summary](glimmer/summary.json)

## From source to answer

[Studio](../web/app.js) sends reviewed extracts, never a hidden file attachment. Timed file parsing is separate from manually pasted sources whose intake time is unknown. The [server](../server.mjs) checks the route, snapshot and allowance, stops background work and binds any proposal to the inputs. [Requests](../engine/requests.mjs) keep the question, source indices, labels, locations, row numbers, numeric lines, correction and exception cues, matches and neighbors. Repeated identical rows share one representation. This is a heuristic for prose. An unrecognized paraphrase may be missed. The [research path](../engine/context.mjs) still limits selected extracts to 5,400 characters, with table boundaries and checked arithmetic. It refuses an oversized required source. The bridge runs the installed serving tokenizer over the rendered text and reserves the full answer allowance plus a conservative 4,096 positions for an image. Excess input stops before generation. It never slices a serialized object.

[The independent validator](../engine/observation-claim.mjs) recognizes dated lines like `Correction 2026-10-04 offset = -0.27 °C`. It checks the proposed string and unit, source, calendar date, governing revision and ambiguity against complete submitted originals. A later different reading requires an explicit correction. A conflicting field, incompatible unit, stray numeric context, withdrawal or missing evidence can prevent acceptance. It verifies what the record reports, without proving that the chosen quantity answers every possible user question. General prose stays a hypothesis. Research checks direction, required references and refusal to assert causation. The model never authorizes a command or checks itself.

The [queue](../engine/queue.mjs) runs independent steps. The [package checker](../engine/record.mjs) recomputes accepted readings from the included snapshot. [Provenance](../web/provenance.js) uses saved participation, including exclusion, cancellation, inherited work and failed attempts. Reuse of a warm worker does not imply reuse of an answer. A checksum establishes internal consistency, not authorship. The performance view includes counts and timings, without prompt text, media or reasoning transcripts. Normal private packages still contain reviewed evidence and can contain AI suggestions. Inspect them before sharing. A model-free public demo has no model controls.

### Request policy glimmer/2

| Decision | Output tokens including reasoning | Budget and fallback |
| --- | ---: | --- |
| Model capability check | 96 | 90 s, exact JSON smoke test |
| Intake or automatic table/evidence route | 384 | Up to 60 s, reserve 2 s. Reject an unsupported answer or keep the original route. |
| General design or direct proposal | 640 | 60 s maximum. Design reserves 2 s. Suggestions stay unverified. |
| Rival explanations or objective challenge | 640 | Up to 60 s, reserve 3 s. Only supplied choices, with reserved outcomes withheld. |
| Research reading | 640 per attempt | Share up to 60 s, reserve 1.5 s. One repair for an invalid or unsupported answer. Optional measurement assistance receives at most 45% of the shared allowance. |
| Plot or measurement helper | 256 then 384 on disagreement | Plot review up to 90 s within the remaining allowance. Both pixel scans decide. Measurement and plot helpers keep separate weights. |

All requests require a complete final turn with a stop finish. A length stop, tool call in place of an answer or missing final message fails. Reasoning and final content share one runtime ceiling. The bridge counts reasoning tokens when supplied and rejects truncation rather than assuming a guaranteed final reserve. A busy worker refuses a concurrent request immediately. A skipped, failed or cancelled review leaves independent checks available. The [acceptance run](glimmer/acceptance.json) separately exercises the production intake cap. Neither proposals nor higher-effort calls are a fallback for missing source material.

## Why these defaults

Checked on 19 December 2026. Meta’s [overview](https://dev.meta.ai/docs/muse-glimmer) and [checkpoint guide](https://dev.meta.ai/docs/muse-glimmer/get-the-model) describe a family of exports. This test covers only the [pinned 1.5 30B Metal INT4 text-and-vision export](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/tree/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9/metal-int4-text-vision) served by [muse-inference 0.1.0rc6](https://pypi.org/project/muse-inference/0.1.0rc6/) on the MLX backend. No CUDA, native GGUF, remote endpoint, tool executor or standalone server was used. The export recipe mentions rc5 for building. The installed serving wheel is rc6.

| Source and question | Measured result | Decision and acceptance check |
| --- | --- | --- |
| [Prompting](https://dev.meta.ai/docs/muse-glimmer/prompting) and Muse Spark Open | Installed Jinja matched the pinned template. A system and user exchange passed. A tool-result sequence returned HTTP 200 but failed the expected answer. JSON object mode returned 400. Streaming yielded a correct final JSON object. A one-token cap ended in length. | Retain one user turn via the runtime. Verify tokenizer, config and template digests. Validate final JSON locally. Leave tools and streaming off. Never store hidden deltas. |
| [Recommended sampling](https://dev.meta.ai/docs/muse-glimmer/settings) | For the same exposure comparison, low, medium, high and xhigh at temperature zero all passed in 3.77, 6.27, 15.65 and 15.36 s. Medium with temperature 1, top-p 0.95 and top-k 64 passed in 6.58 s. The API accepted those parameters. Internal sampler parity remains unverified. | Keep low effort and temperature zero. On five additional objective, rival, test, replacement and disagreement controls, low and medium both got 5/5 with medians of 4.10 and 9.41 s. No evidence for automatic escalation. Resolve conflicts by tracing originals or identifying the gap. |
| [Serving limits](https://dev.meta.ai/docs/muse-glimmer/muse-inference) | One worker each at 4,096, 16,384 and 32,768. Median of three 160-token fixed calls was 1.924, 1.950 and 1.966 s. Peak sampled tree RSS was 19.32, 19.35 and 19.37 GiB. The larger trial used only a small part of its reservation. | Retain 16,384 and concurrency one. The smaller setting has insufficient margin for the image guard. A 2,207-position prompt worked at the default. A deliberately oversized text request was refused before generation. Rebuilding costs another integrity scan plus worker setup. |
| [Quantization](https://dev.meta.ai/docs/muse-glimmer/quantization) | The executed MLX worker showed `--kv_storage=q4_gs32_zpf16`. All five short tests ended in length. The longer 2,207-position control also exhausted 96 output tokens versus a correct 33-token response on default storage. | Keep the runtime’s unquantized default KV. The option concerns full-attention layers. Windowed layers are separate. The worker exposed no trustworthy per-layer allocation counter. The enabled flag and changed behavior do not establish physical KV bytes or memory savings. INT4 describes the weights. |
| [Speculative decoding](https://dev.meta.ai/docs/muse-glimmer/spec-decode) | The [export provenance](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/blob/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9/metal-int4-text-vision/provenance/provenance.json) includes a draft. The MLX log reported DFlash2, block 16, up to seven proposals. Enabled versus disabled median short call 1.95 vs 3.41 s, design 6.27 vs 9.20 s, image 7.86 vs 14.06 s. All five matched controls passed in each arm. | Keep DFlash enabled on this device. Disabled peak RSS was 16.25 GiB. The runtime’s extra draft statistics require a different backend. Acceptance ratios were unavailable. Check the startup signal and correctness before extending this choice to another export. |
| [Prefix cache](https://dev.meta.ai/docs/muse-glimmer/muse-inference) | Two entries reused 680/681 positions on repetition and 666 on a corrected edition. Both answers matched. The first edition already shared 149 tokens with prior work. | Keep zero entries. Source permissions, image, revisions, withdrawal and template identity cannot all be independently keyed or purged through this interface. Archive withdrawal tests apply to the separate local index. The live trace must show zero cached tokens. |
| [Plot policy](../learning/policy.py) | With fixed wording, two colour permutations were wrong on both 128 gray controls and correct on both 128 RGB and 384 RGB controls. The 128 tie failed. The 384 tie and both opposite shifts passed. The labeled whole image and cropped version both passed. | Preserve the 128-plane scan and trained feature contract. Offer optional 384 RGB for larger still images. Compare luminance and scan decision before sending. The 384 rendering uses lossless PNG transport after resampling. It cannot restore details absent from the input. |

[Profile data](glimmer/probe.jsonl) · [Worker flags and additional controls](glimmer/extra.jsonl) · [Probe code](../evals/glimmer/probe.py)

These are short, sequential diagnostic profiles with small counts. The attribution of timing differences to a single flag remains tentative. The direct runtime probes did not expose the CLI timing middleware. Empty timing objects indicate unavailable counters. The production bridge registers that middleware in process. The same chart wording took 196 positions at 128 and 376 at 384. The Studio RGB review expanded 188 text positions to 386 including image framing. A pixel vote is only an inspection order. Two scans independently determine the result or abstain. Video uses two requested timestamps in fixed left-to-right order. No native video or transcript understanding is claimed.

### Packaged Studio

The [six local runs](glimmer/journey.json) used a temporary archive and Chrome restricted to the loopback service. Click to rendered result took 17.016 s cold for the correction, 0.837 s with review disabled, 0.836 s for deterministic retrieval, 6.565 s for colour, 1.110 s with cancellation and 17.734 s for a fresh checked answer after cancellation. Each browser frame probe immediately after launch took 13.6–15.3 ms. These are individual responsiveness samples, not a sustained frame-rate guarantee.

For the correction, Glimmer’s stage took 16.198 s including 6.710 s verification, 3.180 s setup, 1 ms serialization, 3.215 s prefill and 2.950 s decode. The reply used 188 tokens for 322 input positions. Source validation took 9.7 ms. The queue logged 44 ms for replay verification. The separate explicit verification took 70 ms and the offline export took 114 ms. The optional colour file intake took 20 ms. This sequence verified cancellation and reloading in addition to both imports, Markdown attribution and the offline ZIP. No foreground trial waited for an inference slot.

### Device evidence

Apple M4 Pro, 14 CPU cores, 51,539,607,552 bytes, macOS 26.2 build 25C56, Node 24.24.0, managed Python 3.12.16. The initial system memory indicator was 88% free. macOS reported 73,160 free pages of 16 KiB. The percentages and raw pages have different meanings. System swap held at 519.12 MiB across paired inference and fell to 511.12 MiB during the lifecycle control. The 24 GiB installer floor is unqualified for performance.

* One measured cold request took 11.919 s. Checksums took 6.696 s, runtime setup 3.182 s and inference 1.923 s including 1.567 s prefill and 0.347 s decoding. Residual wall time includes process startup, imports and IPC. A warm worker verifies on load, never skips verification on a cold restart.
* The [lifecycle control](glimmer/controls.jsonl) exercised a 50 ms forced deadline, explicit busy refusal, reload, context refusal and idle exit in 90.086 s. Instruments Time Profiler attached to the disposable Python process for eight seconds, overlapping the first full control. Only local profiling data was retained. [Darwin process-tree sampling](glimmer/memory.json) recorded 479 samples and a maximum summed physical footprint of 3,326,771,640 bytes. Peak paired tree RSS was 19.61 GiB including resident mappings. Neither metric is a device-wide unified memory high-water mark. File-backed mappings, GPU allocations and sampling intervals limit comparison.
* Foreground review interrupts background training or prefix construction. A worker already busy cannot take a second prompt. Low memory refuses the request and unloads the worker. The 15% guard uses the same system indicator as background learning. Wall-clock expiry handles late replies after sleep. The pressure branch was injected in a unit test. No forced host sleep, exhaustion or system-wide stress was performed. The installer test replaced network transfers with a short, interrupted fixture.
* [Archive experiments](MEMORY.md) account separately for retrieval and the experimental selector. The small trained K/V tensors used 2,448 bytes and 91 ms to build. A held-out miss ruled out default use. UCT simulates authorized inspections with zero Glimmer calls. It tied the other methods on the Lark controls. Neither path is a runtime KV optimization. The packaged linked-source regression retrieved all five references and accepted a 565-input-token reading on its first attempt. Its full model stage took 21.15 s. It is separate from the paired throughput estimate.

In [12 fresh processes](glimmer/planning.json), a competing historical record triggered 48–96 UCT rollouts. All four combinations recovered the same checked change for three seeds each. Without the learned selector, median search plus checking took 3.4 ms greedy and 9.4 ms with UCT. Median process high-water RSS was 64,960 KiB and 67,152 KiB respectively. With the selector, medians were 3.8 and 9.3 ms and 65,792 and 67,744 KiB. The separate MLX build process peaked at 37.9–38.2 MB. These are process measurements, including runtime overhead. No arm invoked Glimmer. This workload gives no reason to turn on tree search by default.

The [release inventory](glimmer/release.json) compares source files against the signed app and ZIP, hashes the separately installed runtime notices and checks the two original helper files. See [distribution and use](OPENNESS.md#distribution-and-model-use) for boundaries. The offline checker never loads weights. The general openness gate still flags model training provenance, proprietary platform facilities, generated landscape provenance and redistribution rights for third-party material.

## Reproduce locally

Use a supported Mac, Node 24.24, the Mac build prerequisites in [Operations](OPERATIONS.md), Chrome and an existing, verified optional installation. Use a disposable checkout and profile. The Mac builder replaces its own dist output. The following runs use no inference network endpoint. Prepare dependencies before going offline. Run one benchmark at a time, clear other jobs, keep the output directory private and use a new one on each run.

```sh
set -eu
umask 077
root="$PWD"
out="$(mktemp -d)"
mkdir "$out/shots"
export OE_MUSE_HOME="$HOME/Library/Application Support/OpenExplora/muse"
py="$OE_MUSE_HOME/env/bin/python"
test -x "$py"
npm ci
npm run kernel
"$py" -B evals/glimmer/resume.py
OE_TEST_READER=1 npm test
npm run verify
sysctl hw.memsize hw.ncpu machdep.cpu.brand_string vm.swapusage
vm_stat
memory_pressure -Q
for profile in base short packed large nodraft reuse; do
  "$py" -B evals/glimmer/probe.py "$out/probe.jsonl" "$profile"
done
node evals/glimmer/paired.mjs "$out/pairs.jsonl"
"$py" evals/glimmer/summarize.py "$out/pairs.jsonl" > "$out/summary.json"
node evals/glimmer/controls.mjs "$out"
node evals/glimmer/planning.mjs > "$out/planning.json"
for profile in decisions regular-check packed-check; do
  "$py" -B evals/glimmer/probe.py "$out/extra.jsonl" "$profile"
done
node evals/glimmer/acceptance.mjs "$out/acceptance.json"
sysctl vm.swapusage
unset OE_APP_DIR
npm run mac
"$py" -B evals/glimmer/content.py dist > "$out/release.json"
cd "$root/dist/OpenExplora.app/Contents/Resources"
for mode in absent public; do
  OE_MUSE_HOME="$out/missing" ./node "$root/evals/glimmer/studio.mjs" "$out/shots" "$mode"
done
./node "$root/evals/glimmer/studio.mjs" "$out/shots" installed
OE_TEST_READER=1 ./node "$root/evals/review.mjs" "$out/shots"
./node "$root/evals/glimmer/journey.mjs" "$out/shots"
```

The optional profiler can attach to the disposable bridge PID during the lifecycle test with `xcrun xctrace record --template 'Time Profiler' --attach "$pid" --time-limit 8s --output "$out/control.trace"`. Keep the trace local. Do not profile an unrelated process. The packaged tests use loopback and isolated temporary archives. The acceptance test uses temporary links and removes the links only. The 96-token capability check and all eight cases at 384 tokens passed. Observed completions spanned 91–183 tokens. A single follow-up pass does not establish a universal cap.

## Recovery and rollback

**Skip AI review** continues the deterministic work. Disable **Let Glimmer lead** where offered, leave colour review unchecked and use **Restore baseline** under **Local learning** to return to the independent scans. Pause learning separately. **Remove weights** closes the worker and clears downloaded weights and pending proposals. It does not erase private results. Use **Download or resume** after an interruption. A bad partial transfer is discarded. For a corrupt final file remove the weights first, then download again. **Check model** exercises the installed copy.

For a code rollback, quit the local service, make a complete backup of the private data directory and retain a matching offline checker with new packages. Run the previously verified app with its corresponding archive copy. Older code may not understand a checked dated observation. Never overwrite a newer archive with an older executable. Keep the original model and runtime pair together and recheck digests after changes.
