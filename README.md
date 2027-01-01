<h1 align="center">
  <img src="docs/readme/openexplora.jpg" width="100%" alt="OpenExplora — Open discovery. Collective intelligence. Human progress.">
</h1>

<p align="center">
  <strong>An open-source AI research studio.</strong><br>
  OpenExplora explores questions independently, tests competing explanations and shows the evidence behind each finding. Try it on the web or run it privately on your Mac.
</p>

<p align="center">
  <a href="#quick-start">Quick&nbsp;start</a> ·
  <a href="#field-studies">Field&nbsp;studies</a> ·
  <a href="#how-it-works">How&nbsp;it&nbsp;works</a> ·
  <a href="#research-notes">Research&nbsp;notes</a> ·
  <a href="#the-covenant">The&nbsp;Covenant</a>
</p>

<p align="center">
  <a href="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml"><img alt="Reproduction checks" src="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Code under Apache 2.0" src="https://img.shields.io/badge/code-Apache_2.0-12665e"></a>
  <a href="NOTICE"><img alt="Original shareable research under CC BY 4.0" src="https://img.shields.io/badge/research-CC_BY_4.0-85501d"></a>
</p>

## Quick start

[**Open the web Studio**](https://openexplora.com/) · [Try the Seoul Demo](https://openexplora.com/#demo) · [Get OpenExplora for Mac](https://github.com/MoRohn/OpenExplora/releases/tag/v0.1.0)

Start with the illustrated Demo to explore the data without publishing. On the web, a submitted Exploration remains public and searchable until deleted after 90 days without a view or other activity. Withdraw your own from its result in the publishing session or choose **Report publication** to request removal. Others may retain copies. For a private Library, use Standard or Lite on an Apple silicon Mac or run Studio from source.

Run the local Studio with **Node.js 24.14 or later**. The examples include their data and need no install step, account, API key or model.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
npm start
```

Open [Studio on your computer](http://127.0.0.1:4331). Pick **Did pottery imports double?** and choose **Start Exploration**. You’ll see why a rule that fits seven rooms fails in the eighth.

You can also [start with a question alone](docs/DEEP-RESEARCH.md#start-with-a-question). For an open question, review the suggested search terms and choose **Search and start** locally or **Search and preview** in public mode. OpenAlex and Wikipedia receive search terms. Europe PMC can receive shorter terms as a fallback. Where the review lists a data catalog, Deep dive can [check publisher records](docs/DEEP-RESEARCH.md#checking-publisher-tables) even when OpenAlex is unavailable. It can identify a field inside a multi-series chart, check the producer’s release or follow a utility directory to recover a missing bulletin. You can inspect the rows, calculations and exclusions before publishing. Choose the offline option to keep them on your device. Allow about 2½ minutes for Quick check and five minutes for Deep dive. Follow the elapsed timer, then review the findings and their sources before deciding whether to publish.

> **Where your data goes**
>
> Studio keeps a plaintext archive on your computer. The separate public demo publishes accepted questions, extracts and outcomes, including failures. Use only material cleared for public reuse there.

[Build the Mac app](docs/OPERATIONS.md#apple-silicon) · [Run the public demo](docs/OPERATIONS.md#separate-public-demo) · [Check a saved result](#verify-a-result)

## One question, from the web to your Mac

[![An illustrated Han River ride and a question about how cycling changed Seoul.](docs/product/demo.png)](docs/PRODUCT.md)

**How has Seoul’s cycling culture changed the city?** Start with a small puzzle. On weekdays, 16.2% of rentals in the April sample took place between 7 and 10 in the morning. On weekends it was 7.1%. Afternoon rides tell a different story. Inspect the hourly curve, remove any one day and ask whether the pattern holds in a second month.

How much of the apparent change was simply a change in service? Total rentals fell 9.4% in the second week. Matching the 144 hours open in both weeks turns that decline into an 11.9% increase. The system can check when rentals occurred. It cannot tell us who rode to work or whether anyone left a car at home.

Choose **Demo** above the question box in the [web Studio](docs/product/web.png) or either Mac edition. Switch **Match open hours** on and off to see why the answer changes. The walkthrough uses the included observations and spends no public run. Choose **Try this Exploration** to inspect the log and test another time window.

For a web rehearsal, run `npm run demo` and open the [Seoul Demo](http://127.0.0.1:4332/#demo). Review exactly what will be shared before publishing. This local rehearsal has a separate archive and one public run per session.

**Own the discovery engine.** Save the [portable record](docs/product/Seoul.openexplora), then choose **Open Exploration** on the Mac. Test both ideas on November’s log. The weekday morning pattern repeats, but the weekly reversal disappears. Choose **Keep exploring** to follow corrections privately and compare revisions from the Library.

[Review the evidence and installation guide](docs/PRODUCT.md) · [Check the development trials](docs/product/REPORT.md) · [Read the Covenant](#the-covenant)

## Field studies

![Three illustrated studies. A clay jar with broken pieces, a capsule entering the atmosphere and two young fish among kelp.](docs/readme/field-studies.webp)

Each of these simulations starts with a plausible explanation. A second experiment puts it to the test.

### Did pottery imports double?

At a fictional port, archaeologists find **48 fragments** in an earlier deposit and **96** in a later one. Did more jars arrive, or did more of them break?

From seven inventories, OpenExplora learns to count whole jars and add surviving rims. The rule fails in all three rooms held back for testing. In room H, one whole jar and three rims suggest four jars. **Seven separate bases require at least eight.**

Choose **Examine five more rooms → Start Exploration**. OpenExplora tests 4,708 expressions and finds a rule that matches all five new inventories. Each broken jar can leave one complete rim and one complete base. Pairing them gives the smallest possible count.

> **Minimum jars** = whole jars + the larger of the rim and base counts

![Studio reconstructs two deposits. Two whole jars plus eight bases give a minimum of ten earlier jars. One whole jar plus eight rims gives a minimum of nine later jars.](docs/renders/port-pottery.png)

**Twice as many fragments, yet the minimum fell from 10 jars to 9.** Move **Later rim–base pairs** from six to four. Now the same finds represent 11 jars. To say more about trade, the next step is to check which pieces actually fit.

Choose **Reset to minimum** to undo the change. **Parent Exploration** opens the first run. In the public demo, the one-publication limit means you start with the expanded inventory.

[Inspect the inventories](web/featured-studies.js) · [First result](examples/port-pottery/first.json) · [Revised result](examples/port-pottery/revised.json)

### Which heat shield stays cooler?

Seven coated tiles stayed cooler than their bare partners. The eighth ran **100 °C hotter**, enough to reverse the average. Choose **Check a second batch**. All eight new pairs favor the coating. What would you inspect first, the original tile or the probe?

### Do more young fish live in kelp?

Divers counted more fish in kelp overall, but **at every depth they counted more over bare rock**. Five of nine kelp dives were shallow, compared with just one rock dive. Choose **Run a balanced survey** to compare the same number of dives at each depth in both habitats. The counts still leave open whether kelp makes fish harder to see.

## How it works

Describe a problem and add your evidence. Studio [proposes a check](web/guide.js) and shows what it will compare. Review the source extracts, units and definition of success before you start.

| Choose | What Studio does |
| --- | --- |
| **Quick check** | Tests the main idea once and verifies the result. |
| **Deep dive** | Looks for alternatives and exceptions where the method supports them. |
| **Keep exploring** | Reopens an eligible local question when related evidence arrives, preserving earlier answers. |

In a [simulated solar study](docs/MEMORY.md), output appeared to rise **20%**. A later coverage note showed that two zeros meant missing readings. Comparing observed days changed the result to a **4% decline**. The missing days’ output remains unknown.

Use **Search Library** to follow a finding back to its sources. **Keep exploring** can run with the browser closed while the local service is awake. Sleep and shutdown suspend work. Ambiguous connections need your review.

<details>
<summary><strong>Reproduce a correction across three Explorations</strong></summary>

In a fresh local archive, run the **Continuity** examples in order. Choose **Keep exploring** for **Line times**, then add **Workload** and **Timer correction** separately. Open **Library → Since your last visit**.

| Evidence available | How long did line A take compared with line B? |
| --- | --- |
| Eight job times | One minute longer overall. |
| Workload for each job | Two minutes less within both categories. |
| One corrected timer | One minute longer on heavy work and two minutes less on light work. |

[Corrected report](examples/mission-continuity.html) · [Three inputs](examples/mission-continuity.zip) · [Rules and controls](docs/CONTINUITY.md)

</details>

<details>
<summary><strong>Follow a question through the code</strong></summary>

<p align="center">
  <img width="460" src="docs/readme/exploration.svg" alt="Reviewed sources and a plan enter the SQLite queue. OpenExplora runs a bounded experiment, replays and verifies it, then creates the evidence package and updates the local index. Eligible new evidence can return the question to the queue.">
</p>

The [planner](web/plans.js) records the objective. The [queue](engine/queue.mjs) budgets [experiments](engine/observe.mjs). The [checker](engine/record.mjs) replays the calculation before the [report](web/story.js) and [exports](web/outputs.js) present it.

The [index](engine/network.mjs) can suggest a method from another study. A reef survey grouped by depth might suggest comparing materials within humidity groups. Only the materials readings enter those averages. The [scheduler](engine/continuity.mjs) limits revisions and keeps their history.

JavaScript runs the portable calculations. [Rust](rattle/src/main.rs) accelerates selected packing checks. The [Rattle build](tools/rattle.sh) targets compatible Linux hosts.

</details>

## Research notes

| Question | What changes the answer? |
| --- | --- |
| [Can a correction break a tie?](docs/DECISION-MEMORY.md) | In a simulated meter log, excluding one provisional zero turns a tie into a 50% decline. The Library preserves both calculations. |
| [Which design should we test next?](docs/INQUIRY.md) | Three checks can miss a good design. A review sheet lets you fill in the missing measurement and compare all eight designs. |
| [Can a print shop meet every pickup?](docs/PROCEDURES.md) | A [31-minute schedule](docs/renders/procedure/order.png) meets all five deadlines. Finishing three minutes earlier costs one pickup. |
| [Will a Mars mission have enough water?](docs/MARS-WATER.md) | Moving a simulated outage one day later turns a 300-liter reserve from just enough to 300 milliliters short. |
| [Would a three-item limit save boxes?](examples/mission-packing.zip) | The cap used more boxes on 5,180 of 5,341 orders. It never saved a box. [If the cap is mandatory](examples/mission-handling.zip), the compliant methods tie. |
| [Does a periodic dip reveal a planet?](examples/mission-science.zip) | The comparison star dimmed too. A second detector could help separate the signal from an instrument fault. |
| [Can 60 readings catch more brief events?](examples/mission-timing.zip) | Rescheduling raises coverage from 10 to at least 50 of 60 possible starts under the tested drift. Faster drift can cut it to 30. |
| [Can a shorter prompt preserve the evidence?](examples/mission-retrieval.zip) | Going from 45 to 28 whitespace tokens lost an exception. A 33-token selection kept all six passages, but [an earlier model trial](docs/evidence-policy.json) still missed all three answers. |

<details>
<summary><strong>Try your own table or schedule</strong></summary>

The experimental planner can [compare job orders](examples/procedure-order.zip), [vary setup time](examples/procedure-range.zip), [check how much one pair matters](examples/procedure-pairs.zip) or [fit a short formula and test it on reserved rows](examples/procedure-rule.zip). The scheduling search handles at most seven jobs. Review the proposed column roles and priorities.

Run `npm run eval:procedures` with repository history to reproduce the development checks. For a measured comparison using this repository’s files, inspect the [compression record](examples/compression.json) and [round-trip checks](docs/MISSION.md#an-unfamiliar-question).

</details>

<details>
<summary><strong>When should you trust a forecast?</strong></summary>

Choose **All examples → Atmospheric science**. A model can win more comparisons and still make larger errors on average. Studio scores the size of a miss separately from the direction of change.

**Annual series.** Supply a CSV with a `Year` column, one measurement with units and 11–120 consecutive years. Ask “Would a forecast beat the last reading?” Open **Trace the numbers**. With **Keep exploring**, use **Add corrected series** to compare revisions.

Across 6,393 historical predictions for 15 World Bank indicators, the specialist beat the simple baselines on both measures for **four indicators**. Switching to it after three changes in the same direction slightly improved pooled value loss, yet only **three indicators** improved on both measures.

[Annual study](docs/INTEGRATED.md) · [Forecast results](docs/integrated/forecast.json) · [Corrected series](docs/integrated/annual.png)

**Six-hour series.** Supply 11–120 readings with a header such as `Hour,Load MW` and offsets of 0, 6, 12 and so on. Ask “Can we forecast the next reading?” Open **Did learning from earlier misses help?** Each prediction precedes the next observation. The export records every decision.

Across 21,555 predictions on six datasets, the adaptive trial beat the shipped specialist on both measures in every dataset. A simpler fixed-rate learner beat the adaptive one on both measures in three. In a separate 21-country demand study, learning how to update reduced value loss by 6.62% and 6.85% in two training runs. Direction gains were uncertain.

[Forecast methods](docs/FORECASTS.md) · [Learning trials and limitations](docs/ADAPTATION.md)

</details>

### Local readers on Apple silicon

**Standard** includes Glimmer and its runtime. **Lite** includes Google’s [Gemma 4 E4B IT](https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf) for local text review. Both signed and notarized Mac editions include their models and work offline on first run. The public engine runs the calculations without either model.

Meta’s [Muse Glimmer 1.5 30B](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/tree/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9) can review text and images, challenge an objective and propose competing explanations. Independent tools check the result. The [source build](docs/LEARNING.md#install-and-run) also offers **Local only → Download or resume**. The pinned weights are available under [Apache 2.0](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/blob/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9/LICENSE).

<details>
<summary><strong>What did Glimmer and the four specialists contribute?</strong></summary>

**Local learning** trains up to four specialists while Glimmer stays frozen. Plot and measurement helpers flag readings for another look. [Value and direction specialists](docs/FORECASTS.md) compare forecasts against simple baselines. Private candidates stay on your Mac and cannot replace the open weights.

On a 48 GiB M4 Pro, assisted review gave fully supported answers on **7 of 7 synthetic source questions**, including appropriate decisions to withhold judgment. Direct review reached 2 of 7 after revision. The assisted trial changed retrieval, instructions and measurement support together, so it cannot isolate the contribution of each.

Glimmer alone answered **30 of 30 transfer plots** correctly. That trial left no room to measure a gain from the helper. Both helpers remain experimental.

[Source corrections](docs/GLIMMER.md) · [Recorded answers](docs/LEARNING.md#can-glimmer-trace-a-correction-through-the-sources) · [Model card and training](docs/LEARNING.md)

</details>

## Verify a result

Choose **Verify** in Studio to recompute a result. Choose **Outputs → Evidence package** to take it offline. To check the pottery study independently, run these commands from a trusted checkout.

```sh
npm run verify -- examples/port-pottery/first.json
npm run verify -- examples/port-pottery/revised.json
npm run verify
npm test
```

- **What verification establishes.** The [checker](docs/RECORDS.md) can reproduce a calculation from saved inputs. It cannot authenticate the author or establish that a measurement was accurate. Use your own trusted checker with someone else’s record.
- **What to review before sharing.** Exports can include full extracts from earlier work. Check transcripts, OCR and every source. The service listens on loopback. Searching OpenAlex, Wikipedia, Europe PMC, data catalogs or Crossref, opening external links and downloading models use the network.
- **What remains open.** The engine works within supported methods and can miss connections. On a 48 GiB M4 Pro it reached a checked action on five of six [development questions](docs/MISSION.md), including two versions of one decision. Field benefit, low-memory hardware and day-long endurance remain unproven. See the [first-use checks](docs/ACCESSIBILITY.md).

## The Covenant

![Discovery belongs to everyone. A sailboat crosses the mountain lake in daylight.](docs/readme/horizon.jpg)

<p align="center">
  <em>Make every Exploration worth discovering, worth understanding and worth sharing.</em>
</p>

We’re building an open-source, autonomous discovery engine that turns human curiosity into continuous, reproducible research across science, technology and engineering.

<details>
<summary><strong>Read the OpenExplora Covenant</strong></summary>

**Start with the person asking.**

A good question can come from anyone. We will make it possible to pursue one on an everyday computer, without a research lab or years of specialist training.

OpenExplora should first understand the problem you want to solve. Then it should seek out the knowledge it needs and spend limited computing time on the experiments most likely to change what you do next.

**Go beyond what we know.**

What might a dragonfly teach an engineer about flight? We will build AI that connects observations across science, technology and engineering to uncover relationships no single source describes.

OpenExplora should challenge familiar assumptions and propose solutions. It should design and run its own experiments, looking as hard for evidence against its best idea as it does for evidence in its favor.

**Let each discovery lead to another.**

We will show what worked, what failed and what remains uncertain. Anyone who reads a finding should be able to understand it, check the evidence, repeat the work and put the result to use.

With each Exploration, OpenExplora should get better at learning. By recalling relevant work quickly and reusing sound results, it can spend more time on the unknown. It must also revisit conclusions when the evidence changes.

Years from now, someone should be able to pick up where you left off, improve your method and make a discovery of their own.

</details>

[Read the illustrated Covenant in Studio](http://127.0.0.1:4331/covenant/) · [Open in the running Mac app](http://127.0.0.1:4333/covenant/) · [Covenant source](web/covenant/index.html)

## Contribute

**Bring a question we can test.** Tell us what you do today, what else might explain the result and what evidence would change your mind.

[Contribute](CONTRIBUTING.md) · [Research](docs/RESEARCH.md) · [Discovery experiments](docs/DISCOVERY.md) · [Openness audit](docs/OPENNESS.md) · [Dependency inventory](docs/inventory.json)

Code is licensed under [Apache 2.0](LICENSE). Original shareable research is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit OpenExplora contributors, link to the source and license, and identify changes. [NOTICE](NOTICE) covers scope, third-party terms and brand marks. You retain control of your evidence.

[Public performance, release gates and recovery](docs/RELIABILITY.md)
