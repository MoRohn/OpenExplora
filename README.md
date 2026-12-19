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

OpenExplora’s mission is to accelerate discovery across **science, engineering and biology**. We’re building open-source AI that can pursue a research question on an everyday computer, connect findings across disciplines and test its explanations against new evidence.

Did an ancient port import more pottery, or did more of its jars break? Why did a new heat shield run cooler in seven tests and still lose on average? Do divers see more young fish in kelp because of the habitat or because of where they surveyed?

In the local Studio, you can inspect the observations behind a finding, challenge it with a second experiment and share a record that someone else can verify.

## See it work

**Did pottery imports double?** Archaeologists excavating a fictional port find 48 pottery fragments in an earlier storeroom and 96 in a later one. Counting pieces is easy. Working out how many jars those pieces represent takes another step.

OpenExplora learns a simple rule from seven simulated inventories. Count the whole jars and add the surviving rims from broken jars. **It fails all three rooms held back for testing.** In room H, one whole jar and three rims suggest four jars. Seven separate bases mean there must have been at least eight.

In a follow-up, OpenExplora uses those failures to revise the rule. It tests 4,708 expressions and finds one that matches all five new inventories. Each broken jar can contribute one complete rim and one complete base, so the smallest possible count is **whole jars + the larger of the rim and base counts**.

![Studio compares the earlier deposit with 48 fragments and at least 10 jars to the later deposit with 96 fragments and at least 9 jars. Sliders let you vary how many rims and bases belong together.](docs/renders/port-pottery.png)

The fragments doubled, yet the minimum fell from **10 jars to 9**. That leaves the direction of trade open. If only four of the later rims belong with a surviving base, the same finds represent 11 jars. Checking which pieces fit together would tell us more than counting fragments again.

[Inspect the inventories](web/featured-studies.js) · [First result](examples/port-pottery/first.json) · [Revised result](examples/port-pottery/revised.json)

## Try it locally

Use **Node.js 24.14 or later** with built-in SQLite. The examples need no install step, account, API key or model.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
npm start
```

Open [the private Studio](http://127.0.0.1:4331) in a current browser. Each home example includes its data and a follow-up experiment.

1. Choose **Did pottery imports double? → Start Exploration**. Look at the first failed prediction under **What decided it**.
2. Choose **Examine five more rooms → Start Exploration**. Studio keeps the original run and opens a fork with the expanded inventory.
3. Move **Later rim–base pairs** from six to four. Watch the reconstruction change, then choose **Reset to minimum**.
4. Use **Parent Exploration** to compare the runs, **Verify** to recompute a result or **Outputs → Evidence package** to take it offline.

Try **Which heat shield stays cooler?** to investigate an unusual reading across eight paired tests, or **Do more young fish live in kelp?** to see why comparing dives at the same depth reverses a survey’s conclusion.

Local history is stored in plaintext on your machine. The separate public demo exposes accepted questions, extracts and outcomes, including failures. It allows one publication per session, so the archaeology example there opens with the expanded inventory. Only submit material cleared for public reuse there.

[Mac build](docs/OPERATIONS.md#apple-silicon) · [Public demo setup and privacy](docs/OPERATIONS.md) · [What the checker verifies](docs/RECORDS.md)

## Explore with Glimmer on a Mac mini

On a [supported Apple silicon Mac](docs/LEARNING.md), choose **Local only → Download or resume** to install Muse Glimmer 1.5 30B with vision. Glimmer leads the model review. It can challenge an objective, propose competing explanations, check source corrections and inspect visual evidence. Independent tools verify the result.

**Local learning** trains up to four specialists alongside frozen Glimmer. Plot and measurement helpers flag readings to reconsider. The [value and direction specialists](docs/FORECASTS.md) test annual and six-hour forecasts against simple baselines. Under **All examples**, try **Atmospheric science** to see why winning more comparisons can still mean larger average errors. Private candidates stay on your Mac and cannot replace the open weights.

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
