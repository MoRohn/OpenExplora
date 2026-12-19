<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/brand/wordmark-inverse.png">
    <img width="340" src="web/brand/wordmark.png" alt="OpenExplora">
  </picture>
</p>

<h1 align="center">Find out what works. Show the evidence.</h1>

<p align="center">
  <a href="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml"><img alt="Reproduction checks" src="https://github.com/MoRohn/OpenExplora/actions/workflows/checks.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Code under Apache 2.0" src="https://img.shields.io/badge/code-Apache_2.0-12665e"></a>
  <a href="NOTICE"><img alt="Original shareable research under CC BY 4.0" src="https://img.shields.io/badge/research-CC_BY_4.0-85501d"></a>
</p>

OpenExplora’s mission is to accelerate discovery across **science, engineering and biology**. We’re building open-source AI that can pursue a research question on an everyday computer, connect findings across disciplines and test its own explanations against new evidence.

How can we tell whether a distant planet has an atmosphere when the star itself changes brightness? Which measurements reveal a fracture developing inside a turbine blade? Why do some tissues recover faster than others after months in microgravity?

The hardest questions often span all three fields. Keeping humans alive on a voyage to Mars means understanding how the body adapts, how water and gases move through a habitat, and how life-support systems behave when a component fails. OpenExplora’s local Studio lets you investigate one part of a problem, inspect the calculations and challenge the result with another experiment.

## See it work

**Four astronauts. 900 days. Can a 300-liter water reserve cover three days without recycling?**

[NASA demonstrated 98% water recovery on the International Space Station](https://www.nasa.gov/missions/station/nasa-achieves-water-recovery-milestone-on-international-space-station/). In this simulated Mars mission, the crew uses 15 liters a day. If the system eventually returns 98%, the crew loses 270 liters over the voyage. That seems to leave **30 liters to spare**.

Across seven simulated missions, OpenExplora finds that replacing the water lost over the whole trip is enough. Then it tests that rule on three missions it held back. **The rule fails all three.** It accounts for how much water comes back, but misses when the crew needs it.

![A simulated water recovery outage begins after day 870. A 39-liter reserve falls to 24 liters, then 9. The third day’s demand exceeds the reserve by 6 liters before recycling resumes.](docs/renders/mars-water.png)

We give OpenExplora the three failures and five fresh test cases in a fork. It tests 984 expressions and finds a rule that matches **all five new cases**. It compares the total loss over the voyage with the cumulative draw just before recycling restarts. The larger number sets the minimum reserve.

Suppose recycling stops after day 870, when the crew has 39 liters left. The next three days require 45 liters. The crew comes up **6 liters short** before the recovered water arrives.

**How quickly must the system restart?** A [separate daily simulation](tools/check-mars-water.mjs) checks every possible start date. The reserve covers every two-day outage. A three-day outage breaks the budget on 47 of 898 start dates. The simulation illustrates a design tradeoff. It cannot establish flight safety limits.

[Follow the experiment and check the assumptions](docs/MARS-WATER.md) · [First result](examples/mars-water/initial.json) · [Revised result](examples/mars-water/revised.json)

## Try it locally

Use **Node.js 24.14 or later** with built-in SQLite. The example needs no install step, account, API key or model.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
node tools/check-mars-water.mjs
npm start
```

The check rebuilds the water balances and verifies both records. To repeat the Exploration in [the private Studio](http://127.0.0.1:4331), use a current browser.

1. Choose **Library → Import a package** and select `examples/mars-water/initial.json`. Inspect **Reserved matches** and **What decided it**. The first withheld case, an outage starting on day 811, misses by 18 liters.
2. Choose **Fork**, open **trials-10.csv** and replace the extract with the contents of [trials-15.csv](examples/mars-water/trials-15.csv), including the header. Update the source title to `trials-15.csv`, save and select **Start Exploration**.
3. Compare the new formula with **Parent Exploration**. **Replay** steps through the work. **Verify** recomputes the result.
4. Choose **Outputs → Evidence package** to save an offline report and importable `record.json`.

Local history is stored in plaintext on your machine. The separate public demo exposes accepted questions, extracts and outcomes, including failures. Only submit material cleared for public reuse there.

[Start from the raw data](docs/MARS-WATER.md#from-the-raw-inputs) · [Mac build](docs/OPERATIONS.md#apple-silicon) · [Public demo setup and privacy](docs/OPERATIONS.md) · [What the checker verifies](docs/RECORDS.md)

## Explore with Glimmer on a Mac mini

On a [supported Apple silicon Mac](docs/LEARNING.md), choose **Local only → Download or resume** to install Muse Glimmer 1.5 30B with vision. Glimmer leads the model review. It can challenge an objective, propose competing explanations, check source corrections and inspect visual evidence. Independent tools verify the result.

**Local learning** trains up to four specialists alongside frozen Glimmer. Plot and measurement helpers flag readings to reconsider. The [value and direction specialists](docs/FORECASTS.md) test annual and six-hour forecasts against simple baselines. Try the Beijing ozone example to see why winning more comparisons can still mean larger average errors. Private candidates stay on your Mac and cannot replace the open weights.

On a 48 GiB M4 Pro, assisted review gave a fully supported answer on **7 of 7 synthetic source questions**, including cases where it needed to withhold judgment. Direct review reached 2 of 7 after revision. The assisted run changed source retrieval, instructions and measurement support together. [Compare the recorded answers](docs/LEARNING.md#can-glimmer-trace-a-correction-through-the-sources).

Frozen Glimmer answered **30 of 30** transfer plots correctly. That test left no room to demonstrate a helper gain. The helpers remain experimental. See the [model card, training commands and release limits](docs/LEARNING.md) before using them.

## More questions you can test

| Question | What the test found | What to try next |
| --- | --- | --- |
| [Would a three-item limit save boxes?](examples/mission-packing.zip) | The limit improved the algorithm’s score against the optimum but used more boxes on 5,180 of 5,341 orders and fewer on zero. | Skip the optional limit. If [handling rules require it](examples/mission-handling.zip), the two compliant methods tie. [See the counts](docs/DISCOVERY.md). |
| [Can a smaller model input preserve the evidence?](examples/mission-retrieval.zip) | Shortening 45 whitespace tokens to 28 dropped one required exception. A 33-token selection kept all six passages, but in an [earlier SmolLM3 trial](docs/evidence-policy.json) the model missed the answer criterion on all three questions with that selection. | Keep full context and test more questions before switching. |
| [Is the dip a planet or a detector glitch?](examples/mission-science.zip) | The predicted dips repeated. The comparison star dimmed too. | Observe both stars with a second detector around the next predicted dip. Timing alone cannot identify a planet. |
| [Can a monitor catch more brief events with the same 60 readings?](examples/mission-timing.zip) | Six offsets of 0, 0, 2, 4, 1 and 3 seconds cover at least 50 of 60 possible starts under the tested constant drift, up from 10. | Try the exported schedule against an independent event log. Faster drift can cut coverage to 30. |

These are controlled examples. For a measured problem using the project's own files, inspect the [compression comparison](examples/compression.json) and its [round-trip checks](docs/MISSION.md#an-unfamiliar-question).

## What can the planner do with my data?

The experimental planner can [compare schedules](docs/PROCEDURES.md), [test whether a paired change depends on one observation](examples/procedure-pairs.zip) or [derive a short formula and check it on reserved rows](examples/procedure-rule.zip). Review the column roles, units and priorities before starting.

For a smaller scheduling exercise, [try the five-job print shop](examples/procedure-order.zip). Change the objective from meeting deadlines to finishing earliest. The [31-minute sequence](docs/renders/procedure/order.png) meets all five deadlines. Saving three minutes costs one pickup. You can also [vary the setup time](examples/procedure-range.zip).

Run `npm run eval:procedures` with the repository history to reproduce the development checks. Independent practitioner trials remain open.

## How discovery continues

A question can stay open after a run finishes. In a fresh local archive run the three **Continuity** examples in order. Leave **Keep exploring** on for Line times. Supply Workload and Timer correction separately. Open **Library → Since your last visit**.

| New evidence | Line A minus line B |
| --- | --- |
| Eight job times | A takes one minute longer overall. |
| Workload for each job | A takes two minutes less within both categories. |
| One timer correction | A takes one minute longer on heavy work and two less on light work. |

[Open the corrected report](examples/mission-continuity.html) · [Check all three inputs](examples/mission-continuity.zip) · [Explore the rules and controls](docs/CONTINUITY.md)

```mermaid
flowchart LR
  A[Studio and reviewed inputs] --> B[Plan and decision criteria]
  B --> C[SQLite queue]
  C --> D[Bounded workers]
  D --> E[Replay and verification]
  E --> F[Record and exports]
  E --> G[Local evidence index]
  G -->|Eligible new evidence| C
```

The [planner](web/plans.js) records what matters. The [queue](engine/queue.mjs) budgets [experiments](engine/observe.mjs). The [checker](engine/record.mjs) verifies a result before the [report](web/story.js) and [exports](web/outputs.js) present it. The [local index](engine/network.mjs) looks for shared observations, disagreements and ways to reuse a test. A reef survey can suggest comparing a materials experiment within humidity groups. Only the materials data enter those means.

**Run once** ends after a finite run. **Work while idle** waits for an eligible idle Mac. **Keep exploring** can react to local evidence while the service runs, even with the browser closed. Sleep and shutdown suspend work. Ambiguous links need review. The [scheduler](engine/continuity.mjs) limits accepted revisions and preserves prior answers.

## Trust and contribute

- **Check a result.** Run `npm run verify` and `npm test` or use `npm run verify -- examples/compression.json`. For someone else's package, use a trusted checkout with the extracted record. Never execute untrusted checker code. Reproduction cannot authenticate the author or validate a real-world measurement.
- **Control your data.** The source service listens on loopback. Selected links, Crossref searches and optional model downloads need network access. Review OCR and transcripts. Private exports can include full extracts from earlier work. Inspect every source before sharing.
- **Understand the limits.** This release supports bounded tests and can miss relevant connections. On a 48 GiB M4 Pro it reached a checked action on five of six [development questions](docs/MISSION.md), including two versions of the same decision. No field benefit has been measured. Physical 8 and 16 GB devices, day-long endurance and first-time reader studies remain open.
- **Inspect the stack.** JavaScript runs the portable path. [Rust](rattle/src/main.rs) accelerates selected packing work. The [Rattle build](tools/rattle.sh) targets compatible Linux hosts. Local inference uses an optional [pinned checkpoint](engine/model.mjs). The [openness audit](docs/OPENNESS.md) documents unresolved model provenance, optional platform components, generated art and third-party rights.

Bring a problem, the current approach, a rival explanation and a check that could prove the proposed improvement wrong. See [contributing](CONTRIBUTING.md), [research](docs/RESEARCH.md), [discovery experiments](docs/DISCOVERY.md) and the [dependency inventory](docs/inventory.json).

Original software is under [Apache-2.0](LICENSE). Original shareable research is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit OpenExplora contributors, link to the source and license, and identify changes. [NOTICE](NOTICE) covers scope, third-party terms and brand marks. You retain control of your own evidence.
