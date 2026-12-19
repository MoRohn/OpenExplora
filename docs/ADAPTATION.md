# What improves when OpenExplora learns from its misses?

The [inspection study](INQUIRY.md) extends the learning experiments to signal searches, design trade-offs and reading across sources.

**Mac mini study · 19 December 2026 · Local candidate**

Learning reduced six-hour forecast error across six datasets. A separate experiment found that learning **how to update** improved electricity demand estimates across two training streams. Its direction forecasts were less conclusive. For finding sources, simple keyword ranking remained competitive. The evidence supports showing a comparison in Studio and continuing private trials. It does not support changing the default research policy.

## Try a six-hour Exploration

Provide one CSV with 11–120 rows. Use a header such as `Hour,Load MW`, with offsets 0, 6, 12 and so on. Ask “Can we forecast the next reading?” Open **Did learning from earlier misses help?** in the result. The table compares value and direction separately. An exact prediction scores zero. Smaller losses are better.

[Inspect the result on a corrected weather series](adaptation/trial.png) · [Open the packaged app checks](adaptation/native.json)

The [forecast engine](../engine/adaptation.mjs) starts with ten readings and proposes nine actions, including repeating the most recent observation, using the same time yesterday or last week, consulting the existing specialist, and using similar prior observations. Until a full week exists, the weekly proposal uses yesterday. The controller freezes each choice before revealing one observation. The outcome supplies a loss for every proposal. Exponential weighting reduces the influence of costly actions. A second set of weights tracks which learning rates and memory lengths have worked. The value output uses a weighted median and the direction output a weighted probability.

The trial resets on each series. An offline package includes the individual predictions in `feedback.csv` and the prior state digests, updater weights and control scores in the checked record. Verification reconstructs the decisions. Changing only the final observation cannot change the forecast that preceded it. A correction starts a new replay and excludes the superseded original from private training. Older records without the trial retain their original calculation.

## What changed in the forecasts?

Each cell gives **scaled absolute error / Brier loss**. Scaled error is absolute error divided by itself plus the mean absolute change over the preceding ten readings. Direction is a strict increase. A tie counts as no increase. Values are averaged over predictions within each dataset.

| Historical observations | Predictions | Shipped specialist | Fixed learning rate | Adaptive rates |
| --- | ---: | ---: | ---: | ---: |
| [Capital Bikeshare](https://archive.ics.uci.edu/dataset/275/bike+sharing+dataset) | 2,607 | .3472 / .1296 | .1797 / .0822 | .1768 / .0817 |
| [Seoul rentals](https://archive.ics.uci.edu/dataset/560/seoul+bike+sharing+demand) | 1,326 | .3436 / .1075 | .2360 / .0850 | .2296 / .0843 |
| [Metro interstate traffic](https://archive.ics.uci.edu/dataset/492/metro+interstate+traffic+volume) | 4,823 | .3292 / .1064 | .1385 / .0784 | .1376 / .0785 |
| [Household electricity](https://archive.ics.uci.edu/dataset/235/individual+household+electric+power+consumption) | 5,110 | .3748 / .2022 | .3115 / .1716 | .3141 / .1732 |
| [Appliance energy](https://archive.ics.uci.edu/dataset/374/appliances+energy+prediction) | 499 | .3469 / .1718 | .2692 / .1455 | .2746 / .1462 |
| [Air quality and weather](https://archive.ics.uci.edu/dataset/360/air+quality) | 7,190 | .3755 / .1552 | .3389 / .1401 | .3405 / .1407 |

Over **21,555 predictions**, both losses fell relative to the shipped specialist in every dataset and each of its three chronological sections. The paired 95% intervals excluded zero against the shipped specialist in all six datasets. Adding seasonal predictors accounts for part of this gain. Equal weighting uses the same proposals without updating and lost on both averages in all six datasets. Fixed-rate learning beat the adaptive variant on both metrics on three datasets. No dataset cleared the full adoption gate against every alternative.

The [protocol](../evals/adaptation/protocol.json) and [scores by channel and period](adaptation/forecast.json) include two previously studied controls. In Beijing, adaptive losses were .3497 / .1832 versus .3644 / .1950 for the specialist. On 6,393 annual World Bank predictions, the trial lost on both measures, .3678 / .2114 versus .3573 / .2004. Studio keeps annual forecasts unchanged.

The [converter](../evals/adaptation/series.py) samples local clock readings every six hours. These are individual readings, not six-hour totals. It discards gaps, conflicting duplicates and missing-value codes. Each gap or 112-reading boundary starts fresh. Every included segment needs at least eleven readings. Resampling uses 2,000 paired draws over 112-slot calendar blocks, grouping simultaneous channels. A gap can make an episode cross a block. The smallest dataset has just five blocks. Serial dependence, shared weather and repeated sites limit precision. Intervals are descriptive and unadjusted for multiple comparisons.

## Does a better update rule transfer?

The [private learner](../learning/feedback.mjs) uses an exact policy gradient over the finite action set for value and optimizes expected Brier reward for direction. It learns how each action should respond to past losses relative to its peers. The fixed learner trains starting preferences with a constant update rule. The recursive learner can also adjust its response to recent errors, daily and weekly errors, and accumulated evidence. Supervised imitation targets the best individual action on each observation. The policy objective is a surrogate for the final median forecast. Qualification always measures the actual output.

The [matched comparison](../evals/adaptation/transfer.json) uses [Open Power System Data](https://data.open-power-system-data.org/time_series/2020-10-06) and a separate [Tetouan city dataset](https://archive.ics.uci.edu/dataset/849/power+consumption+of+tetouan+city). Stream A trained on Austria, Belgium and Czechia. Stream B used Denmark, Spain and France. Each used three successive training windows. Within a stream all methods started from zero, used identical observations, ran twelve passes per window and had identical inference inputs. Each head had to improve on the new qualification period without degrading its pooled earlier checks. Rejected heads reverted to their parent. The evaluator then reloaded frozen successors in another process. Each starts a fresh history for every test episode.

1. **Initial transfer.** On 8,976 demand predictions across four held-out European countries, both streams improved the average of both metrics over the fixed learner. Solar, wind and the three Tetouan zones gave mixed results. [Initial results](adaptation/power-results.json)
2. **Replication without retraining.** On 44,268 predictions across the 21 remaining grids, stream A improved both metrics over fixed in only 5 countries. Stream B did so in 18. The result depended on the training stream. [Replication design](../evals/adaptation/replication.json) and [results](adaptation/replication-results.json)
3. **Refinement.** Based on those misses, I narrowed the experiment to demand and added feedback from the same weekly period, the adjacent weekly period and the weekly warm-up boundary. I retrained the earlier learner and all controls on demand alone. The [follow-up](../evals/adaptation/refinement.json) used an earlier, previously unscored time interval in those same 21 grids. This is a historical follow-up on known locations. It is not an independent deployment test.

| 59,364 shared predictions | Fixed | Earlier rule | Weekly feedback | Countries with lower value loss than fixed |
| --- | ---: | ---: | ---: | ---: |
| Stream A | .18987 / .07079 | .18621 / .07032 | .17687 / .07024 | 19 of 21 |
| Stream B | .18987 / .07166 | .18557 / .07158 | .17730 / .07096 | 20 of 21 |

The two streams score the same observations. Against the fixed update rule, scaled error fell **6.85% and 6.62%**. The 95% paired intervals for the absolute change were [−.01504, −.01077] and [−.01403, −.01096], resampling 30 simultaneous time blocks. Against the earlier rule, it fell **5.01% and 4.46%**. Montenegro had the largest regression against fixed, +.01277 and +.01013. Both direction intervals against fixed included zero. Only 11 countries improved both metrics in each stream. The [full results](adaptation/refined-results.json) retain these failures. The joint gate stayed closed.

## Finding evidence and knowing when to stop

The [research policy](../engine/research-policy.mjs) previously learned to stop on an answerable case after seeing only gaps. The updated ledger isolates older checkpoints, balances answerable and missing-evidence training examples, reserves fresh probes, checks overlapping source digests in the replay window and rejects lost support, false support or premature stopping. It must beat both the parent and the existing reader. The [original failure](integrated/transfer.json) and [retest](adaptation/transfer.json) show the change after restart. On the synthetic register tasks the existing reader still tied the best trained policies.

The [ranking trial](../engine/ranking.mjs) uses relevance judgements as rewards for a first source. It differentiates expected reward over the candidate list. The adaptive optimizer tracks gradient magnitudes and responds to prior qualification results. Local trials use independently checked links in completed research records. Ranking experiments run in shadow. The normal Library search and final checker remain unchanged.

| [BEIR collection](https://github.com/beir-cellar/beir) | Queries | Hybrid search | Keyword search | Adaptive A / B |
| --- | ---: | ---: | ---: | ---: |
| SciFact | 300 | .3815 | .6649 | .6630 / .6644 |
| NFCorpus | 323 | .1957 | .3065 | .3039 / .3057 |
| ArguAna | 1,298 | .2634 | .4133 | .4022 / .4021 |
| SciDocs | 1,000 | .1539 | .1539 | .1548 / .1506 |

Higher nDCG@10 means more relevant sources were ranked near the top. [Full results](adaptation/search.json) include supervised and fixed-gradient controls. The two streams split training queries from SciFact and NFCorpus. ArguAna and SciDocs supplied transfer queries only. The evaluator keeps the first occurrence of each normalized query within a collection, prioritizes test queries, removes self matches and uses the Studio candidate limits. SciDocs exceeds the 12,000-document vector budget and falls back to keyword retrieval. Documents may recur across queries. These bounded rankings measure retrieval, not complete research answers or official leaderboard performance. The learned policy did not reliably beat keyword search.

## Mac verification and reproduction

The [signed candidate](adaptation/release.json) completed [32 Explorations in eight private training windows](adaptation/native-learning.json) using public grid observations in a disposable profile. Two value updates and one direction update qualified. Checkpoint hashes matched after every restart and the subsequent trial loaded the retained rule. Withdrawing the first input removed all eight dependent checkpoints. The `retained` field includes ordinary specialist training. The new rule has a separate `feedback.accepted` pair.

After pausing training, the same app checked one sealed example per UCI dataset. The harness independently recomputed 612 pairs of losses. These examples overlap the historical analysis and add no new statistical evidence. [Separate UI checks](adaptation/native.json) verified two corrected series, four offline exports, restarts and public-demo isolation. Glimmer stayed frozen. These numerical runs use the CPU and do not establish a gain in Glimmer reasoning. The 24-hour observation remains stopped.

Run from the repository root with Node 24.24.0, Python 3.12, curl and unzip. The command writes to a fresh temporary directory. The download option fetches pinned public archives. Keep upstream material local and review each provider’s terms before redistribution. The [source manifest](../evals/adaptation/sources.json) and [power converter](../evals/adaptation/power.py) specify the inputs and hashes.

```sh
npm run eval:adaptation -- --download
# Alternatively, supply the folder containing the same named raw files
npm run eval:adaptation -- "$raw"
cmp "$out/fingerprints.json" docs/adaptation/fingerprints.json
node evals/integrated/transfer.mjs
npm test
npm run verify
```

Use the printed directory as `out`. It holds traces, original and rejected candidates, frozen successors and summaries. [Reference fingerprints](adaptation/fingerprints.json) bind the model files and results. Original evaluation code follows Apache-2.0. Original shareable research follows CC BY 4.0. The upstream archives, private trials and model installations remain separate.

On a Mac with a separately built candidate and an isolated copy of the pinned runtime, run the following checks. They launch the candidate on temporary loopback ports, create disposable stores and remove them on exit.

```sh
OE_MUSE_HOME="$isolated_muse" node evals/adaptation/native.mjs "$app" "$out"
mkdir -p "$out/ui"
node evals/integrated/native.mjs "$app" "$out/ui"
```

The local verification run passed 115 automated tests, both example replays, the integrated comparison, five regression suites and two rendering checks. The [openness audit](OPENNESS.md) still blocks release on model and landscape provenance, proprietary Mac components and third-party redistribution review.
