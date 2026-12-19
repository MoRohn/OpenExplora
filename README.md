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

OpenExplora’s mission is to give anyone with an everyday computer the tools to investigate problems that shape their lives. We’re building open-source AI that can pursue a question independently, test competing explanations and show its work so others can challenge the answer.

**Who benefits, who gets left out, and what would change the decision?** A clinic can shorten average wait times while people who need an interpreter wait longer. A faster bus timetable can leave night-shift workers without a ride home. A school can raise reading scores and still miss the children who need the most help.

We want a community working on food access, affordable housing, clean water or climate resilience to be able to try a method developed elsewhere, check it against local evidence and share what held up. That exchange goes both ways. A question from a neighborhood can open a new line of inquiry in science, engineering or machine learning.

Today you can bring a question and reviewed evidence to the local Studio, [compare alternatives](docs/PROCEDURES.md) and revisit the decision when new evidence arrives.

## See it work

**Seven pantries are waiting. Which one should the food bank ask for one extra minute?**

In this synthetic shift, one line packs orders for seven pickups. Changing carton size takes time. The team wants to meet as many cutoffs as possible, then finish as early as possible. OpenExplora tests **5,040 sequences at each of ten changeover times** and checks the best scores with a second algorithm.

With four-minute changes, exactly one sequence meets every cutoff. At five minutes, none does. Following the deadlines gets four orders ready on time. Grouping by carton size gets six, but **Ash** finishes 59 minutes late. Another sequence misses just one cutoff by a single minute. It loses the tie because the shift ends ten minutes later.

![Three schedules with five-minute changes. Deadline order meets four cutoffs and grouping meets six. Moving Cedar’s cutoff to minute 40 and reordering gets all seven ready by minute 83.](docs/renders/pantry-shift.png)

**Ask Cedar.** A [separate check](tools/check-pantry.mjs) tries all seven one-minute extensions. Only moving Cedar’s cutoff from minute 39 to 40 works. With that change, OpenExplora switches its recommendation. Start with Ash, pack Bay and Dale back to back in small cartons, then switch to large cartons for Cedar. All seven make it. At six minutes per change, even that extra minute falls short.

[Follow the calculation](docs/PANTRY.md) · [Original record](examples/pantry/original.json) · [Cedar fork](examples/pantry/cedar.json)

## Try it locally

Use **Node.js 24.14 or later** with built-in SQLite. The example needs no install step, account, API key or model.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
node tools/check-pantry.mjs
npm start
```

The check reproduces both records and counts the schedules that work for each one-minute extension. To try the decision yourself, open [the private Studio](http://127.0.0.1:4331) in a current browser.

1. Choose **Library → Import a package** and select `examples/pantry/original.json`. To start from the CSV instead, use [the question and two input files](docs/PANTRY.md#from-the-raw-inputs).
2. Expand **4 min** and **5 min** under **What decided it**. Compare the finish and cutoff for Ash. Choose **Fork**, open **pickups.csv**, change Cedar’s `39` to `40` and save.
3. Keep **Meet as many cutoffs as possible**, then select **Start Exploration**. Open **5 min** again. Try **Parent Exploration** to compare, **Replay** to step through the work or **Verify** to recompute it.
4. Choose **Outputs → Evidence package**. Unzip it and read `index.html` offline. The included `record.json` can be imported into another Studio.

Local history is stored in plaintext on your machine. The separate public demo exposes accepted questions, extracts and outcomes, including failures. Only submit material cleared for public reuse there.

[Studio preview](docs/renders/mission/studio.png) · [Mac build](docs/OPERATIONS.md#apple-silicon) · [Public demo setup and privacy](docs/OPERATIONS.md) · [What the checker verifies](docs/RECORDS.md)

## Explore with Glimmer on a Mac mini

On a [supported Apple silicon Mac](docs/LEARNING.md), choose **Local only → Download or resume** to install Muse Glimmer 1.5 30B with vision. Glimmer leads the model review. It can challenge an objective, propose competing explanations, check source corrections and inspect visual evidence. Independent tools verify the result.

**Local learning** can train small plot and measurement helpers from verified private Explorations. The helpers can ask Glimmer to reconsider a reading. A controller compares reading strategies and training schedules. Private weights stay on your Mac. The [open helper weights](learning/open/manifest.json) use only synthetic examples.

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
