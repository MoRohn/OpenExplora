# Which pantry can make all seven pickups possible?

[Shift note](../examples/pantry/shift.txt) · [Pickup table](../examples/pantry/pickups.csv) · [Original run](../examples/pantry/original.json) · [Cedar fork](../examples/pantry/cedar.json) · [Independent check](../tools/check-pantry.mjs)

A food bank has one packing line, three carton sizes and seven orders ready at opening. Each pantry has a pickup cutoff. Suppose one pantry can give the team one more minute. **Which call is worth making?**

The names, durations and cutoffs are synthetic. We chose these inputs to illustrate a decision that changes sharply with a measurement. No real pickup, field trial or model inference is involved.

## What the team asked for

Count each pickup equally. First minimize how many orders miss their cutoffs, then finish the shift as early as possible. A finish exactly at the cutoff counts. Pack one entire order at a time. The first setup is free and every change of carton size takes the same number of minutes within a shift. Assume no interruptions, travel or extra loading time.

OpenExplora compares the listed order (earliest deadline first), the best order that keeps each size together, and the best order with no grouping requirement. For each of ten switch times, it tries all 7! = 5,040 sequences. A [second algorithm](../engine/judge.mjs) keeps track of completed subsets, the last size and the number of switches. For otherwise identical states it can discard a prefix with more misses because the remaining choices and elapsed time are the same.

| Minutes per switch | On time in deadline order | Best grouped | Best unrestricted | Sequences meeting all seven | With Cedar’s extra minute |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 7 | 6 | 7 | 21 | 21 |
| 2 | 7 | 6 | 7 | 10 | 10 |
| 3 | 7 | 6 | 7 | 5 | 5 |
| 4 | 5 | 6 | 7 | 1 | 1 |
| 5 | 4 | 6 | 6 | 0 | 1 |
| 6–9 | 3 | 5 | 6 | 0 | 0 |
| 10 | 2 | 5 | 6 | 0 | 0 |

The first three result columns count pickups using the original cutoffs. The last two count complete, on-time **sequences**, computed separately by the example checker. Each row in the 6–9 range has the same counts.

## The cost of the tie-breaker

At five minutes per change, the seven orders need 63 minutes of packing. Group the three sizes and just two switches bring the finish to **73 minutes**. The winning grouped order leaves Ash until last, 59 minutes past its cutoff. Pack Ash first in the sequence below and the shift takes **83 minutes**. Now only Cedar misses, by one minute.

Both schedules miss one pickup. The stated tie-breaker prefers the faster finish even though one pantry waits much longer. A team that cares about the length of a delay should revisit that priority before acting.

![Three five-minute scenarios, with the finish minute shown inside each order. The grouped schedule leaves Ash late. Changing Cedar’s cutoff permits an all-on-time schedule with four switches.](renders/pantry-shift.png)

## Why only Cedar works

At five minutes per switch, try extending **any one** cutoff by one minute. You can narrow the search by hand.

1. **Ash must go first.** Even the shortest other order, Bay, would push Ash to minute 4 + 5 + 7 = 16. Its latest possible cutoff is 15.
2. **Bay must go second.** Ash then Bay finishes at 16. Even the shortest remaining order takes nine minutes. Putting it between them would push Bay past 24.
3. **Cedar and Dale must come next.** Inserting another pantry would require at least 41 minutes of packing and two switches for those first five orders. The later of Cedar and Dale would finish no earlier than 51, well past either cutoff.
4. **Dale must precede Cedar.** Doing Cedar first puts Dale at 16 + 5 + 9 + 5 + 10 = 45, past even an extended cutoff of 42. Dale uses the same size as Bay, so doing Dale first puts it at 26 and Cedar at 26 + 5 + 9 = **40**. Only Cedar can make that work.
5. **Elm, Fern, Grove is forced.** Elm uses Cedar’s size and needs 11 minutes. Either other job before Elm pushes it to at least 72, past 64. After Elm, putting Grove before Fern would push Fern to 83, past 68.

| Packing sequence | Carton | Packing minutes | Original cutoff | Finish at 4 min per change | Finish at 5 min per change |
| --- | --- | ---: | ---: | ---: | ---: |
| Ash | Medium | 7 | 14 | 7 | 7 |
| Bay | Small | 4 | 23 | 15 | 16 |
| Dale | Small | 10 | 41 | 25 | 26 |
| Cedar | Large | 9 | **39** | 38 | **40** |
| Elm | Large | 11 | 64 | 49 | 51 |
| Fern | Medium | 11 | 68 | 64 | 67 |
| Grove | Small | 11 | 91 | 79 | 83 |

The fork moves Cedar’s cutoff to 40. That leaves zero slack at Cedar and one minute at Fern. At six minutes per switch no sequence meets every revised cutoff. Before promising a pickup, measure actual changeovers, check whether the pantry can wait and confirm that the line can start with every order ready.

## From the raw inputs

With Node.js 24.14 or later, run `npm start` from the repository root. Open [Studio](http://127.0.0.1:4331) and paste this question.

> If changing carton size takes 1 through 10 whole minutes, which sequence meets the most pickup deadlines? Break ties by finishing earliest.

1. Choose **Add sources → Choose files**. Select both `pickups.csv` and `shift.txt` in `examples/pantry/`. Wait for both to say **Ready**, then choose **Explore**.
2. Check **Meet as many cutoffs as possible** and **Run once**. Select **Start Exploration**. Under **What decided it**, open **4 min**, **5 min** and **6 min**. Compare **Listed**, **Best grouped** and **Best unrestricted**.
3. Choose **Fork** and open **pickups.csv**. Replace `Cedar,Large,9,39` with `Cedar,Large,9,40`, select **Save** and **Start Exploration**. Open **5 min** again. Use **Verify** to recompute and **Parent Exploration** to return to the first run.
4. For a counterexample, fork the original and give Ash the minute instead. The best score at five minutes stays at six pickups.

## Reproduce the proof

Run these commands from the repository root. Neither starts the server or uses an archive.

```sh
npm run verify -- examples/pantry/original.json examples/pantry/cedar.json
node tools/check-pantry.mjs
```

The standard verifier replays three observations per record. Its `cases` field counts packing lists for a different solver and reads zero here. Inspect `record.steps` in each JSON file for the compiled procedure and the final `artifact.result.results` with all ten comparisons.

The [example checker](../tools/check-pantry.mjs) verifies the records, checks the fork against the raw files and independently enumerates schedules by number. It recalculates finishes and scores for both runs, then tries each of the seven individual extensions against every order at five minutes per switch. Only Cedar has a count of one. The seven-way comparison is a separate test written for this example. Studio solves the scheduling question for whichever cutoffs you supply.

To regenerate the chart with the development dependencies and Chrome available, run `node tools/render-pantry.mjs`. The [renderer](../tools/render-pantry.mjs) reads both checked records. The bars show packing duration, the hatching marks changes and the numbers give finish times. See the [procedure limits](PROCEDURES.md) for supported inputs and search bounds.
