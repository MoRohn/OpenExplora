<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/brand/wordmark-inverse.png">
    <img width="340" src="web/brand/wordmark.png" alt="OpenExplora">
  </picture>
</p>

<h1 align="center">Explorations you can revisit, verify and build on</h1>

<p align="center">
  <a href="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml"><img alt="Reproduction checks" src="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Code under Apache 2.0" src="https://img.shields.io/badge/code-Apache_2.0-12665e"></a>
  <a href="NOTICE"><img alt="Original shareable research under CC BY 4.0" src="https://img.shields.io/badge/research-CC_BY_4.0-85501d"></a>
</p>

OpenExplora is a local research studio. Bring a question, review the evidence and choose a test. Each finished **Exploration** gives you a finding, its strongest limitation, the steps behind it and a way to challenge it.

A shaded street can look hotter in a survey even when it is cooler in **every** matched comparison. Open the urban climate example to see which visits produce that reversal. Then inspect the sensor rows, change the sample or take the calculation offline.

[Quick start](#quick-start) · [Follow a changing answer](#follow-a-changing-answer) · [Read a final draft](examples/finding.md) · [See the evidence](docs/EDITORIAL.md) · [Build for Mac](docs/OPERATIONS.md#apple-silicon) · [Contribute](CONTRIBUTING.md)

![OpenExplora studio with a question field and example Explorations in astronomy, urban climate and AI research](docs/renders/studio.png)

## Quick start

Use **Node.js 24.14 or later** with built-in SQLite and a current browser. Runtime assets are included. The core tests and Explorations run without a package install, account, API key or model.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
npm start
```

Open [127.0.0.1:4331](http://127.0.0.1:4331). Choose **All examples → Packing boxes → Explore**, check the proposed rule and select **Start Exploration**.

1. Follow item **F** between the arrangements. Its weight stays the same, but the second arrangement eliminates an entire box.
2. Select the proof to inspect the lower bound. **Verify** independently replays the observations. **Replay** shows why the search expanded.
3. Under **Challenge the finding**, open **10 kg · 2 max**. Choose **Fork with this change** and start the new run. Three boxes now really are necessary. Use **Parent Exploration** to return.
4. Choose **Outputs → Evidence package**. Unzip it and open `index.html` offline. Use **Library → Import a package** with the extracted `record.json` to continue in another installation.

<details>
<summary>See the packing proof and the effect of changing the constraints</summary>

![The same six items fill three boxes under first-fit decreasing and two under an optimal arrangement. The gap disappears under a two-item limit.](examples/comparison.svg)

Every list of one to five whole weights from 1 to 10 kg passed. Four of the 5,005 six-item lists failed. This is a calibration problem with a known class of counterexamples. The two independent searches provide a way to check the scope of the claim.

</details>

## Follow a changing answer

**Is line A slower than line B on comparable jobs?** In a fresh local archive, open **All examples** and start the three **Continuity** Explorations in order. Keep the first on **Keep exploring**. Run the other two separately. Return to **Library → Since your last visit** after each one.

| What arrived | A minus B | What the evidence supports |
| --- | --- | --- |
| Line times | +1 minute overall | A averages longer. The jobs may differ. |
| Workload | −2 minutes for both heavy and light jobs | A averages less time within each load. The pooled comparison reverses. |
| Timer correction | +1.75 overall, +1 heavy, −2 light | The reversal no longer holds across both loads. |

OpenExplora matches the eight job IDs, checks the arithmetic and links each revision to its inputs. **Verify inputs** checks the assembly. **Replay** follows the calculation. Each earlier answer remains readable. This synthetic example shows how job mix can mislead. It cannot establish what caused the differences.

[Read the corrected report](examples/continuity.html) · [Download the verified package](examples/continuity.zip) · [Inspect the comparison and limits](docs/CONTINUITY.md)

![Revision three with the corrected overall, heavy and light job gaps](docs/renders/continuity-return.png)

**Run once** consults eligible local history and finishes. **Keep exploring** maintains a local question for supported updates. **Work while idle** adds Mac inactivity checks. Automatic follow-up currently handles explicitly scoped measurement tables and linked register corrections. Other methods retain the next proposed test for review. [See scheduling and recovery](docs/OPERATIONS.md#standing-questions).

## Test a prediction before seeing the result

Choose **All examples → Discovery · when packing fails → Explore**. OpenExplora compares past experiments, saves a prediction and checks it on new lists. At seven items, a three-item cap erased 76 apparent mistakes. **It saved zero boxes.** Open a row to see the actual arrangements and why the minimum changed.

Try **Discovery · the invisible signal** for a timing problem. Move the readings without adding any, then see where the new schedule fails. Both studies work offline. Use **Fork** to change the source or select **All tests without a link** to check whether the analogy contributed.

[Study and controls](docs/DISCOVERY.md) · [Packing package](examples/packing-boundary.zip) · [Timing package](examples/cadence.zip)

## Follow a correction across two visits

In **All examples**, choose **Deep research · first visit**. Three reports repeat the same 20% solar claim. Trace the school log to the meter, open the April correction, then test the revised result. The correction changes which days count. It leaves the cause unresolved.

[Read the Exploration](docs/DEEP-RESEARCH.md) · [Open the PDF](docs/renders/juniper.pdf) · [Inspect the rows](examples/juniper.csv) · [Download the package](examples/juniper.zip)

The local search rule can follow an explicit reference to a separate data-quality bulletin. In the transfer example a shutdown explains a zero that must stay in the calculation. The reversible rule resolved two more cases in a seven-case synthetic evaluation. Neither model by itself satisfied the complete evidence criteria. See [the measurements and limitations](docs/DEEP-RESEARCH.md#what-the-measurements-show).

## Read real runs

These reports come from the application using purpose-built examples. Download the HTML or ZIP to read locally. The PDFs open directly on GitHub.

| Question | What changed the answer | Outputs |
| --- | --- | --- |
| Does heaviest first always work? | The same 20 kg fits in two boxes. A count limit changes the proof. | [PDF](docs/renders/after/packing.pdf) · [Draft](examples/finding.md) · [HTML](examples/packing.html) · [ZIP](examples/packing.zip) |
| Did clouds halve rooftop production? | One cloudy day beat a clear day. The transcript supplies neither site nor date. | [PDF](docs/renders/after/solar.pdf) · [Film](examples/solar.mp4) · [Captions](examples/solar.vtt) · [HTML](examples/solar.html) · [ZIP](examples/solar.zip) |
| Can shorter AI context preserve every citation? | A candidate passed development and dropped the child fare exception on separate documents. Keep full context. | [PDF](docs/renders/after/retrieval.pdf) · [HTML](examples/retrieval.html) · [ZIP](examples/retrieval.zip) |

The other examples use a comparison star, street temperatures, coral surveys and conflicting accounts of a trail opening. The observations are synthetic. A comparison can expose a confounder without establishing its cause.

### One record, several ways to use it

The [outputs menu](docs/renders/outputs.png) offers a source-linked Markdown draft, an editable SVG, a script-free HTML report, a JSON record and a CSV when there is a sensitivity analysis. The ZIP adds a decision timeline, exhibits, a file manifest and a portable checker. Timecoded illustrated material includes WebVTT captions. The [record guide](docs/RECORDS.md) explains what each check establishes.

To replay the two included records using this checkout, run the following commands.

```sh
npm run verify
npm test
```

To check another record, use `npm run verify -- /path/to/record.json`. Use your own trusted checkout for data from another person. **Never execute code from an untrusted archive.** A successful replay establishes that the supplied observations follow from the submitted extracts and rules. It cannot authenticate the author or verify that a source described the world accurately.

## How it works

| Layer | Responsibility |
| --- | --- |
| [Studio](web/app.js) | Preview extracts, review a typed plan, schedule work and open a result. |
| [Queue](engine/queue.mjs) | Store observations in SQLite with a full-text index, content hashes, budgets and restart recovery. |
| [Continuous discovery](engine/continuity.mjs) | Match eligible inputs across the archive, wake affected questions and [verify the assembly](engine/assembly.mjs) before accepting a revision. |
| [Experiments](engine/observe.mjs) | Select the next bounded step from the previous observation. Methods cover exact packing, numeric and matched comparisons, light curves, passage review, linked register research and a fixed retrieval benchmark. |
| [Native kernel](rattle/src/main.rs) | Accelerate packing search and evaluation with Rust. A pinned [Rattle build path](tools/rattle.sh) targets compatible Linux hosts. |
| [Checker](engine/record.mjs) | Replay the record without the model. For packing, a second enumeration and subset dynamic program cross-check the optimizer. |
| [Editorial layer](web/story.js) | Bind findings to evidence, calculate [sensitivity](engine/challenges.mjs) after the run and derive the [exports](web/outputs.js). |

**Local by default.** Source mode listens on loopback. Selected link retrieval, explicit Crossref searches and optional model downloads require network access. Explorations use reviewed text snapshots. Keep original files separately. Audio and video need a reviewed transcript. Source review uses lexical checks and can miss disagreement or mistake a denial for a conflict.

**Publication is separate.** A public demo has its own store. Its accepted submissions, including failed runs, are public. Review extracts and rights before publishing anything. A private ZIP can include complete extracts from earlier Explorations, including method examples. Review every source before sharing. See [operations and privacy](docs/OPERATIONS.md).

## Measurements and limits

On one 48 GB Apple M4 Pro, the recorded median for the six-item search was **1.52 ms** with Rust and **2.78 ms** in JavaScript over 20 measured iterations. The complete seven-step queue run took **73 ms** at the median, excluding HTTP and rendering. The seven comparison tasks showed **no reduction in cases** from observation feedback. [Measurements](docs/measurements.json) · [Method](evals/run.mjs)

The synthetic retrieval test reduced 45 whitespace tokens to 28 and recovered five of six target passages. That loss failed the acceptance rule. The [local model trials](docs/model-measurements.json) are small routing and citation checks. They do not establish general model quality.

This is an early working release. Rattle compilation, a full offline device trial, constrained 8 GB and 16 GB Macs, 24-hour reliability and five-reader usability tests remain open. The [openness audit](docs/OPENNESS.md) lists exceptions for model provenance, platform components and generated artwork. See [verification procedures](docs/OPERATIONS.md#release-checks) and the [editorial comparison](docs/EDITORIAL.md).

## Contribute and reuse

Start with a small example where an apparently good answer fails. Include the observation that should change the result and an independent way to check it. See [CONTRIBUTING.md](CONTRIBUTING.md), the [research notes](docs/RESEARCH.md) and the [dependency inventory](docs/inventory.json).

Original software is under [Apache-2.0](LICENSE). Original shareable research is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit OpenExplora contributors, link to the source and license, and identify changes. [NOTICE](NOTICE) covers scope, third-party terms and brand marks. You retain control of your own evidence.
