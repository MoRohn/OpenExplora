# The six-liter shortfall on day 873

[First Exploration](../examples/mars-water/initial.json) · [Revised Exploration](../examples/mars-water/revised.json) · [Assumptions](../examples/mars-water/assumptions.txt) · [Daily simulation and checks](../tools/check-mars-water.mjs)

**Can four astronauts depend on a 300-liter reserve for a 900-day mission if water recycling stops for three days?** In this simulation, the answer depends on when it stops. Shift the same outage from day 851 to day 852 and the reserve goes from just enough to 300 milliliters short.

## Where the numbers come from

NASA’s [water recovery demonstration aboard the ISS](https://www.nasa.gov/missions/station/nasa-achieves-water-recovery-milestone-on-international-space-station/) reached 98% recovery. NASA describes roughly one US gallon per crew member per day for drinking, food preparation and hygiene. Its [2020 Mars mission duration study](https://ntrs.nasa.gov/api/citations/20210025427/downloads/HEO-DM-1002%20Mars%20Mission%20Duration%20Guidance%202020-09-28%20FINAL.pdf#page=2) includes a four-person scenario with up to 900 interplanetary days.

We use those figures for scale. All trials are synthetic. The 300-liter reserve, outage dates and recovery behavior are choices for this example. NASA did not measure these shortfalls.

- The four crew members together draw 15 L per day. The regular working supply is separate from the reserve. On a normal day the loop returns 14.7 L and the reserve replaces 0.3 L.
- During a single outage the reserve covers the full 15 L each day. Wastewater is stored. Immediately **after** the last interrupted draw, the system returns 98% of that stored volume in one batch.
- The reserve must cover the largest cumulative draw at any point. Reaching exactly zero passes this arithmetic test. A negative balance shows unmet demand. The ledger continues below zero to measure how much extra water the crew would have needed.

## First Exploration · a convincing rule fails

OpenExplora receives a [ten-row table](../examples/mars-water/trials-10.csv) of simulated missions. Each row gives three quantities that can be calculated for a proposed outage and a target, the minimum starting reserve found by tracking water day by day. The first seven examples all have an early enough outage that the largest draw occurs at mission end. The shortest exact rule is simply `Reserve = MissionLoss`.

The [procedure](../engine/procedure.mjs) fixes that rule before testing the last three rows. It fails every one.

| Mission days | Outage begins | Days offline | Predicted reserve | Simulated requirement | Underestimate |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 900 | Day 811 | 3 | 270 L | 288 L | 18 L |
| 750 | Day 701 | 2 | 225 L | 240 L | 15 L |
| 800 | Day 691 | 4 | 240 L | 267 L | 27 L |

The first failing case has the same mission length, recycling efficiency and downtime as two earlier cases. Only the start day changed. By day 810, the crew has already used 243 L of its reserve. Three draws of 15 L bring the peak to 288 L before the batch returns.

## Fork · what sets the minimum?

In the [expanded table](../examples/mars-water/trials-15.csv), the original ten rows become development data. Five additional rows are reserved for confirmation. We made this fork explicitly. The initial failures count as evidence for revising the rule and receive no credit as fresh confirmation.

OpenExplora tests 984 expressions in its bounded search. Four shortest expressions fit, including equivalent ways to order the inputs. The chosen rule matches all five reserved rows. A [second evaluator](../engine/judge.mjs) checks the arithmetic.

```text
Reserve = max(MissionLoss, PriorLoss + PausedDraw)
```

The rule follows from the shape of the water balance. Cumulative reserve use rises until the end of the interruption, drops when stored water returns, then rises again. Its highest point must be either just before the return or at mission end. The two peaks occur at different times, so adding them would count some losses twice.

| Mission days | Outage begins | Days offline | Mission loss | Prior loss + interrupted draw | Predicted and observed minimum |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 900 | Day 871 | 3 | 270 L | 261 + 45 L | **306 L** |
| 900 | Day 851 | 3 | 270 L | 255 + 45 L | 300 L |
| 900 | Day 852 | 3 | 270 L | 255.3 + 45 L | 300.3 L |
| 820 | Day 501 | 6 | 246 L | 150 + 90 L | 246 L |
| 1,000 | Day 966 | 1 | 300 L | 289.5 + 15 L | 304.5 L |

![On day 870 the reserve holds 39 L. The next two draws leave 24 L and 9 L. The draw on day 873 exceeds the remaining balance by 6 L.](renders/mars-water.png)

On day 873 the recovery batch eventually returns 44.1 L. Crediting that water before the third draw would conceal the shortfall. Even a system that recovers the promised fraction can fail the availability test.

## Engineering decision · how long can recovery take?

The [example checker](../tools/check-mars-water.mjs) independently models each day in integer milliliters. It regenerates both input tables, replays both records and compares the revised formula with the simulated peak for every possible two- and three-day outage wholly within a 900-day voyage.

| Outage length | Start days tested | Starts exceeding 300 L | Largest reserve needed |
| --- | ---: | ---: | ---: |
| Two days | 899 | 0 | 299.4 L |
| Three days | 898 | 47 | 314.1 L |

For three offline days, 45 L must remain at shutdown. At a loss of 0.3 L per normal day, the crew can complete at most (300 − 45) ÷ 0.3 = 850 days before the interruption. Starts on days 852 through 898 exceed the budget. Estimating the probability of a shortfall would require data on when failures occur.

**Next experiment.** Compare a two-day restoration target against an extra 14.1 L of accessible reserve for three days of downtime. The two-day case has only 0.6 L of margin at its worst point. Measure the delay from restart to the first usable water and repeat with variable crew demand and gradual reprocessing. This simplified model excludes leaks, contamination, repeated faults, processing limits and safety margins. It cannot size a flight system or establish crew safety.

## From the raw inputs

Run `npm start` from the checkout root using Node.js 24.14 or later. Open [Studio](http://127.0.0.1:4331) and paste the question.

> For a crew of four on a long Mars mission, can you derive a formula for the minimum water reserve that holds up when recycling stops temporarily?

1. Choose **Add sources → Choose files**. Select `trials-10.csv` and `assumptions.txt` from `examples/mars-water/`. When both show **Ready**, select **Explore**. Check that the target is **Reserve (L)** and select **Start Exploration**.
2. Look for **0 / 3** reserved matches. Under **What decided it**, line 9 is the first failed prediction. The header counts as line 1.
3. Choose **Fork** and open **trials-10.csv**. Paste the entire contents of `trials-15.csv` into the evidence field. Change the source title to `trials-15.csv`, save and start again. Keep the order of the rows because it determines which examples are held back.
4. Look for **5 / 5** reserved matches. Choose **Verify**. In either saved JSON record, inspect `record.steps[0].artifact.compiled` for the split and expression, and `record.steps[2].artifact.result.predictions` for row-by-row results.

For a browser-free replay, run both commands from the repository root.

```sh
npm run verify -- examples/mars-water/initial.json examples/mars-water/revised.json
node tools/check-mars-water.mjs
```

The standard verifier replays three observations per record. Its `cases` counter refers to a different packing solver. The example checker performs the additional outage sweep. The scenarios were chosen to expose the rule’s boundary. Agreement with a synthetic ledger establishes consistency inside the model. Independent hardware data would be needed to test its assumptions.

With Chrome and the development dependencies available, `node tools/render-mars-water.mjs` rebuilds the [chart](renders/mars-water.png) from the checked simulation.
