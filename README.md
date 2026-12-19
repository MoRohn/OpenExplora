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

OpenExplora’s mission is to help people everywhere solve important problems in machine learning, science and engineering. We’re building open-source AI that can pursue a question independently on an everyday computer, connect findings across fields and test possible solutions. By making discoveries easier to verify, share and build on, we aim to shorten the time it takes for a solution found in one community to improve lives in many others.

Today you can bring a question and reviewed evidence to a local Studio, compare a proposed solution with current practice and take away a checked result or the next measurement to make.

## See it work

**Would a three-item limit save boxes?** The rule made a common packing algorithm match the optimum in 76 more cases. It also raised the minimum number of boxes. Across 5,341 seven-item orders, the limit used more boxes on 5,180 and fewer on **zero**.

![OpenExplora recommends skipping an optional cap and shows the counts, two example orders and the limits of the simulation.](docs/renders/mission/packing.png)

If the goal is fewer boxes, skip the cap and test exact placement on your own orders. If the cap is mandatory, 5,295 unrestricted placements are invalid. Both compliant methods use **16,023 boxes** in total. Keep the simpler one. The simulation gives every eligible order equal weight. It cannot tell you how much time your team would spend packing.

[Optional cap · verified package](examples/mission-packing.zip) · [Mandatory cap · verified fork](examples/mission-handling.zip) · [How the comparison works](docs/MISSION.md)

## Try it locally

Use **Node.js 24.14 or later** with built-in SQLite and a current browser. The core works without an install step, account, API key or model. Local history is stored in plaintext on your machine. A separate public demo exposes accepted questions, extracts and outcomes, including failures. Only submit material cleared for public reuse there.

```sh
git clone https://github.com/MoRohn/OpenExplora.git
cd OpenExplora
npm start
```

Open [the private Studio](http://127.0.0.1:4331). Choose **Will a cap save boxes? → Explore** and check the baseline and the proposed constraint. Select **Start Exploration**.

1. Open a 14 kg or 15 kg order. Check which items move.
2. Choose **Actions → Fork**, make the three-item cap required and start again. Use **Parent Exploration** to compare the two decisions.
3. **Replay** steps through the work. **Verify** recomputes it. **Verify inputs** checks linked archive records when present.
4. Choose **Outputs → Evidence package**. Unzip it and read `index.html` offline. Use **Library → Import a package** with `record.json` to continue locally.

![The Studio invites a question, a voice note or files and offers examples in machine learning, science and engineering.](docs/renders/mission/studio.png)

[Mac build](docs/OPERATIONS.md#apple-silicon) · [Public demo setup and privacy](docs/OPERATIONS.md) · [What the checker verifies](docs/RECORDS.md)

## Explore three fields

| Question | What the test found | What to try next |
| --- | --- | --- |
| [Can a smaller model input preserve the evidence?](examples/mission-retrieval.zip) | Shortening 45 whitespace tokens to 28 dropped one required exception. A 33-token selection kept all six passages, but the [local model](docs/evidence-policy.json) missed the answer criterion on all three questions with that selection. | Keep full context and test more questions before switching. |
| [Is the dip a planet or a detector glitch?](examples/mission-science.zip) | The predicted dips repeated. The comparison star dimmed too. | Observe both stars with a second detector around the next predicted dip. Timing alone cannot identify a planet. |
| [Can a monitor catch more brief events with the same 60 readings?](examples/mission-timing.zip) | Six offsets of 0, 0, 2, 4, 1 and 3 seconds cover at least 50 of 60 possible starts under the tested constant drift, up from 10. | Try the exported schedule against an independent event log. Faster drift can cut coverage to 30. |

These are controlled examples. For a measured problem using the project's own files, inspect the [compression comparison](examples/compression.json) and its [round-trip checks](docs/MISSION.md#an-unfamiliar-question).

## Can you design a test from my data?

“Would grouping jobs by paper help us meet more pickup deadlines?” Both paper types average five minutes. That leaves the real question open. From a table and a note, the experimental planner builds a timing calculation, checks 120 orders and verifies the best scores with a separate subset algorithm.

With a three-minute changeover, **A → B → D → E → C** meets all five deadlines in 31 minutes. Finishing the batch in 28 minutes misses one. Each row must be ready at opening and the machine must handle one at a time.

![The Studio compares listed, grouped and unrestricted orders and offers the chosen sequence.](docs/renders/procedure/order.png)

[Try the inputs and inspect the method](docs/PROCEDURES.md) · [Download the checked package](examples/procedure-order.zip) · [See where the recommendation changes](examples/procedure-range.zip)

Run `npm run eval:procedures` with the repository history to reproduce the development checks. The planner also tests paired measurements and derives short formulas from examples. Review inferred units and priorities. Independent practitioner trials remain open.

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
