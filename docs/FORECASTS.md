# What changes after a forecast fails?

Choose **All examples → Atmospheric science → Explore**. The Shunyi record begins at midnight on March 1, 2016. The value specialist wins 12 of 28 comparisons and loses nine. Its larger misses still make the last reading a better estimate on average. Inspect the worst miss, then open **All examples** to compare the water access series in Ghana.

Under **All examples**, **Signal discovery** and **Human innovation** use simulations. A telescope has 48 readings to catch a drifting pulse. A prosthetics lab must schedule seven print jobs. Change a deadline or the time needed to switch material and inspect the schedules that survive. Neither example supplies field evidence.

## Run your own check

Choose **Forecast a series** or ask for a forecast and provide one unquoted CSV. Use 11–120 complete observations. The first heading must be Year or Hour. The other heading names a single measurement with units. Advance by one year or six elapsed hours. Do not interpolate gaps. Check the sampling interval and units before running.

The first forecast uses ten observations. Each new reading becomes available only for subsequent forecasts. The optional local Glimmer review receives the opening ten readings, first forecast, question, source label and rules. Keep answers out of labels and questions. This is a retrospective calculation with explicit slicing. The original extract is present in the worker. There is no physical embargo or guarantee that published statistics match their historical release vintages.

- The **value specialist** chooses a one-step rule. The Studio reports mean absolute error in the original unit. Look for a few large errors even when the model wins more often.
- The **direction specialist** estimates the probability of a strict increase. Its Brier score is the mean squared distance between that probability and the binary observation. Ties count as no increase. The comparator uses the fraction of increases over the nine previous changes.
- The next prediction remains unverified. New data may reverse a recommendation. Neither policy knows physical constraints, causes or the cost of an error. The exported predictions.csv and decision.json preserve the calculations. The checker verifies the versioned weights and replays each step.

## Results on this Mac mini

Lower scores are better. The pooled value loss is absolute error divided by the sum of that error and the mean absolute change in the history. A perfect prediction scores zero. This bounded loss allows pooling different units. The reports also include ordinary errors separately for each variable.

| Held-out study | Cases | Carry → value loss | Frequency → Brier | Both improved | Gate |
| --- | ---: | ---: | ---: | ---: | --- |
| [First annual trial](learning/annual-first.json) | 4,536 | .4341 → .3600 | .1935 → .1833 | 5/10 indicators | Failed |
| [Revised annual trial](learning/annual.json) | 6,393 | .4200 → .3573 | .2189 → .2004 | 4/15 new indicators | Failed |
| [Six-hour sensor trial](learning/sensors.json) | 11,642 | .3833 → .3669 | .2456 → .1957 | 8/11 channels | Passed |

The first trial missed the majority and year requirements. After inspecting it, we expanded development to the original 20 indicators, added interactions for volatility, reversals and repeated readings, and regularized action probabilities. The second audit used 15 different indicators. Both metrics improved in all seven pooled years and five seeds, yet value loss rose on nine indicators. The gains concentrate in smooth series. Annual policies are experimental comparisons. The product keeps both baselines visible.

The sensor extension froze annual coefficients, added daily lag features and four candidate rules, and reused both policies. Four new sites and four consecutive time blocks each improved on both metrics. Paired 95% bootstrap intervals for loss reduction were .0098–.0231 and .0428–.0570. The three channels held out of sensor training together **lost** on value (.4124 versus .4071). Dew point and carbon monoxide regressed on value, rain on direction. The sensor gate requires positive lower bounds and improvement on a majority of channels as well as every seed and time block. It does not establish reliable performance in new cities.

All five revised annual and sensor runs improved both pooled metrics from the first to sixth training window. More data and computation arrived in later windows. With matched update counts, adaptive reinforcement beat supervised training on value in each replication. Direction gains over supervised training were inconsistent. A fixed reinforcement schedule was competitive. **The evidence does not establish that the controller learns to train better.** These are repeated fits on common data, not independent replications of discovery. No Glimmer inference, private data, plot or measurement weights were used in this benchmark. Whole-product decision quality requires separate testing.

## Data and reproduction

The [first 20 indicators](../evals/annual/sources.json) and [15 additional indicators](../evals/annual/external.json) come from World Development Indicators, World Bank and the listed providers, December 16, 2026 snapshot. Each link identifies its provider, units and terms. The extracts retain annual values for 1990–2022 for economies with a listed region. Missing observations remain null. A fixed hash of the economy code assigns separate training, selection and audit groups. Target years are 2000–2011, 2012–2015 and 2016–2022 respectively. No updates see the audit economies. The 8,875 cases on the original indicators in the revised report are a diagnostic repeat.

[Chen, S. (2017). Beijing Multi-Site Air Quality. UCI Machine Learning Repository](https://doi.org/10.24432/C5RK5G) provides the hourly observations. We retain 11 numerical channels at 00, 06, 12 and 18 local time. The first six sites in alphabetical order provide training for two years. The next two provide one year for model selection. The final four provide the last year for testing. Skip any incomplete window. The [sensor protocol](../evals/annual/sensor-protocol.json) lists site indices, time boundaries and strides. The score report groups consecutive 365-slot blocks and resamples weeks across sites. Annual trials resample economies. Overlapping histories, common shocks, correlated sites and related indicators limit these intervals. All extracts and their transformations are shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [original weights](../engine/outlook-v1.json) and code use Apache-2.0.

Each [policy update](../learning/annual.mjs) computes a full-feedback contextual bandit gradient. It enumerates the action distribution and uses the revealed outcome to reward low loss. For direction, the expected product of two independent signed prediction errors gives squared probability error. The supervised controls fit the closest action and the increase label by cross-entropy. The adaptive arm uses an upper confidence bound to choose uniform sampling or extra replay of high-contrast cases. A shared selection set gates each specialist separately. Rejected updates still inform the controller. See the [annual protocol](../evals/annual/protocol.json), [runner](../evals/annual/run.mjs) and window hashes in each report. Seed 17 was specified in advance. The other four seeds test sensitivity.

Reproduce offline on Node 24.24.0 from the repository root. Exact digests can depend on runtime arithmetic.

```sh
out=$(mktemp -d)
node evals/annual/run.mjs "$out" --first --audit
cmp "$out/annual.json" docs/learning/annual-first.json
node evals/annual/run.mjs "$out" --audit
cmp "$out/annual.json" docs/learning/annual.json
node evals/annual/run.mjs "$out" --sensors --audit
cmp "$out/sensors.json" docs/learning/sensors.json
cmp "$out/annual-v3.json" engine/outlook-v1.json
```

To compare with current provider files, run `python3 evals/annual/prepare.py "$out"` and repeat with `--external`. Run `python3 evals/annual/stations.py /path/to/download.zip` on the UCI download. A different vintage can fail the digest check. Use the checked-in snapshots for replay.

## Local learning

With Glimmer installed and private learning enabled, four distinct completed local series at the same cadence can start an idle trial. Built-in series, imported runs, derivatives and public runs are ineligible. A separate process updates the two specialists, holds out the last series, checks for identical training and probe histories and compares with the parent. It keeps up to 12 training and 24 probe series. Overlap across separate revisions or older windows can escape detection. The next private window can inherit accepted weights and controller feedback. A paused update reruns from the committed parent. Owner exclusion revokes dependent windows. Private candidates never enter serving or public packaging. No claim of live private-model improvement follows from offline scores.
