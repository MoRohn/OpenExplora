# What changed at Juniper School?

[First visit](renders/juniper-first.png) · [Return visit](renders/juniper-return.png) · [Phone](renders/juniper-phone.png) · [Printable report](renders/juniper.pdf) · [Final draft](../examples/juniper.md) · [Daily data](../examples/juniper.csv) · [Offline evidence package](../examples/juniper.zip)

**The clip's 20% increase depends on two zero codes.** The revised register identifies both as missing readings. The average across observed days fell 4%. Neither comparison tells us whether the software update changed production. This is an illustrative Exploration with synthetic sources. It does not describe a real school.

| Available rule | Before the update | After the update | Change |
| --- | --- | --- | --- |
| March 1, edition 1 | 100 kWh / 10 days = 10 | 120 kWh / 10 days = 12 | +20% |
| April 1, edition 2 | 100 kWh / 8 observed days = 12.5 | 120 kWh / 10 days = 12 | −4% |

The first period's **ten-day total remains unknown**. For the windows to tie, the missing days would have to supply 20 kWh together. That is a testable boundary. Recover those two days from a second logger, check calibration, then compare sunlight and temperature under matched conditions. No such log is in the fixture. The report keeps hypothetical replacements separate from observations.

## Try both visits

1. Choose **All examples → Deep research · first visit → Explore**. Inspect the submitted documents. Start the Exploration and open the source trail.
2. Choose **Open the April correction**. It creates a separate draft with one new extract. Start the Exploration again. Select either striped day to see the original mark and the correction. Open **Parent Exploration** to go back. The return visit is also available directly from the examples list.
3. Choose **Test a reusable search rule** locally. Review the six qualification cases and the rejected rule. Select **Try a different site** and keep the coverage option enabled. At Lark, the extra lookup reaches the shutdown bulletin. A real zero stays in the denominator. Three cubic metres per day becomes four, a 33.33% increase. The comparison cannot attribute the change to the valve.
4. Choose **Roll back policy**. Reopen the Lark question without that search route. The answer stays unresolved because the meaning of the zero is missing. Previously finished records keep their original decisions.
5. Use **Outputs** for the checked report and its editable editions. Import the extracted JSON to continue locally. The checker in the Juniper ZIP reproduces 34 files. Follow the [trust guidance](RECORDS.md) before executing anything.

## Where information was lost

| Run or replay | Earliest failure | One change and its effect |
| --- | --- | --- |
| [Packing calibration](../examples/public.json) | No missing evidence. Exhaustive search and a separate minimum checker agree. | Adding the two-item limit forces three boxes. |
| Juniper, plausible claim | SQLite FTS5 matches the clip, blog and reprint before the log. They are three leads from one apparent origin. | Diversifying the first three candidates allows the meter log through. The query then follows M17 to register E72. |
| Lark, stalled | The register names a coverage bulletin under a different code. A direct lookup stops short. | A scoped lookup of Q26 recovers an explicit shutdown rule. The nearby Q27 record is inapplicable. |
| Juniper, return visit | Reusing the first interpretation would count rows 2 and 7 of W0 as observed. | Adding only edition 2 changes the denominator. The update applies solely to those two rows of E72. E73 is a different register. |
| Small model, complete input | Even with all decisive extracts, a model can still infer a causal rise. | Grammar constrains syntax. The independent calculation and citation checks reject the unsupported interpretation. |

The [trace](deep-results.json) includes corpus digests, indexed queries, selected IDs, resource measurements, failures and policy qualification. IDs are zero-based source positions in the [synthetic snapshots](../web/research-fixtures.js) and [test cases](../evals/research-set.mjs). Daily row numbers are one-based within each window. The [full package](../examples/juniper.zip) includes step dependencies, predictions, source hashes, decisions, measured worker time and the remaining search budget.

## Start with a question

Enter a question such as “Can we achieve virtually unlimited, physically, affordable clean energy?” and choose **Explore**. Attachments are optional. For open questions, Studio shows the suggested search terms before contacting anyone. Choose **Search and preview** in public mode or **Search and start** locally. Use **Preview without search** or **Start offline** to skip external discovery. Questions with attached evidence and self-contained experiments use their existing checks.

The browser sends search terms to OpenAlex and English Wikipedia. If those searches fail, are rate limited or return no relevant passages, it can also search Europe PMC for reusable abstracts. Each service sees its search terms and the network request. Check the terms for private details before searching. Each abstract or encyclopedia request has a nine-second deadline. If the first round fails, Studio tries shorter queries and an independent catalog. It keeps partial results, stops contacting rate-limited providers and can recover previously screened extracts from the same tab for identical terms for up to 30 minutes. If it cannot recover any, it prepares a research plan without claiming a factual answer. Cancelling a search leaves the public run unused.

| Mode | Search time | Rounds | Maximum extracts |
| --- | --- | --- | --- |
| Quick check | About 2½ minutes | 8 | 6 |
| Deep dive | About 5 minutes | 16 | 10 |

Expand **Review all search terms** to inspect the proposed searches. Keep the tab open. The [review](../web/research-review.js) starts a different lookup every 20 seconds. Slow or background tabs can take longer. The timer shows elapsed time and the bar counts completed rounds. The screen also shows the current query, records screened, distinct matches and any failed requests. The browser ranks complete sentences and flags measurements, possible exceptions and projections. Check the passages against the linked originals. The report draws on the saved extracts. A proposed comparison or scenario still needs an independent check. The public worker stays offline and checks the saved evidence after you approve publication.

### Checking publisher tables

For a question with dates, Deep dive can also match the requested fields to a data catalog before the first abstract request. Review the displayed terms and provider first. The Web service receives those terms only when the lookup is selected. The data providers receive metadata, period, file and series requests. Names in a filing search are matched against the downloaded index. The catalog cannot read a Library or consult published answers. The offline choice skips retrieval.

- The general annual comparison searches the World Bank’s current country and indicator dictionaries. It checks one or two named countries, the indicator, its units and both endpoints. If the same rate has national and modeled estimates, both definitions are shown separately. Compiled national indicators may use different definitions from a census.
- If that catalog is unavailable or finds no match, Deep dive searches the [Our World in Data chart index](https://ourworldindata.org/sitemap.xml). For example, ask “How did electricity generation in India and Brazil change from 2005 to 2021?” The service checks the series title, variable ID, producer attribution, reuse flag, units, geography and years. It compares the [CSV and indicator JSON](https://ourworldindata.org/easier-to-reuse-our-data) values and flags a missing format. Conflicting values, competing matches in the selected search and incomplete endpoints stop the calculation. Agreement between formats checks extraction. Both come from the same series. For a compatible [Ember release](https://ember-energy.org/data/yearly-electricity-data/), Deep dive also checks the producer’s current file, shows both sets of changes and flags any disagreement. The headline keeps the catalog figures. When a producer file cannot be checked, the report says so. Follow the variable metadata to investigate differences in scope, precision or release date.
- One file can contain several indicators. For example, ask “How did electricity generation from solar change in two countries?” and specify the countries and years. Deep dive selects a column by its published name or display label and checks it against the variable ID and endpoint values. It requires both representations for a multi-series chart. An ambiguous column or an incompatible requested unit leaves the comparison open. “TWh” and “terawatt-hours” denote the same unit.
- Catalog event counts compare matching UTC windows and a stated magnitude threshold in the USGS global earthquake catalog. They reconcile unique event identifiers against the count service. The list and count have the same origin.
- Private foundation searches match names in annual IRS e-file indexes, then check calendar-year 990-PF filings, XML identity and Part I totals. This covers up to two organizations and two to five years. A missing or ambiguous filing leaves the comparison open.
- Hourly comparisons use German grid load and available generation series from SMARD. Ranking uses local calendar boundaries and UTC intervals.
- Cuban evening forecasts use dated national bulletins on public utility channels. Deep dive searches by month, checks the utility’s public directory for additional regional channels and retries missing dates before trying CiberCuba’s archives. When the index skips a date, it can page back in the public timeline from a later verified post. The fourth field on a discovered post’s source row links to its directory. It checks the text against the local publication date and compares the forecast with El Alambique’s table when available. The source trail lists each date, reference and bulletin text digest. Reposts count once. If only a transcription survives, compare the reported change with the bulletin-only calculation. If two versions differ and only one balances, the saved row also lists the competing post, digest, directory if applicable, and three disputed readings. A post with two different peak forecasts requires a separate post confirming one of them. If two regional versions both balance, the calculation excludes that date and shows what each version would change. Other unresolved disagreements stop the comparison. A lone inconsistent deficit is excluded and tested separately. Specifying the exact calendar halves by date or by day count also works. When asked for a shortfall, Deep dive compares demand minus availability on the same usable days.
- When dates are missing, the headline is limited to observed days. At least 75% of calendar days must have bulletins, and at least 80% of each half must have usable readings. The analysis never inserts zero for a missing day. It tests how the result could change if those days took the low or high end of the observed range. If the range spans zero, the direction can reverse under that scenario.
- Release comparisons discover suitable score tables through the Epoch AI catalog. A wait ends at the first qualifying release in the published table. A missing match keeps the average open. US economic comparisons use supported BEA and BLS fields via FRED and the latest matched quarter by default.

Inspect **Sources and method** in the report for exact records and rows. Check whether the selected field, geography, dates and unit answer the question. Catalog coverage is limited. A failure leaves ordinary search available. A checked table takes precedence over text matches. Replaying the saved rows tests the arithmetic. It cannot authenticate a submitted document, establish causation or reveal a later revision. Check attribution and permission before publishing any extract.

Web and the source checkout share search and recovery logic. Previously installed Mac builds may have older search code. Both platforms use [research abstracts](../web/source-search.js) marked CC BY or CC0 on OpenAlex or Europe PMC and versioned Wikipedia introductions. They filter duplicates and preserve attribution.

### Read and save the report

Quick check and Deep dive open with an answer, a coverage chart, cited findings and the checks most likely to change the result. Deep dive looks for additional scenarios and exceptions. Coverage counts how many extracts mention each topic. An extract can appear in several rows. These counts give no measure of consensus. When a single passage gives two labeled values with matching units, the report can plot them on one scale. Other figures stay with their study and source number. If no evidence is available, the report shows a proposed research plan and leaves the answer open.

On the web, choose **Save report without publishing** in the preview to keep an HTML copy. To publish, review the extracts and confirm separately. In completed Explorations on the web or Mac, choose **Save report** for offline HTML or **Print or save PDF** for the print layout. **Outputs** includes an editable SVG, a Markdown draft and an evidence package with the original record and a replay checker. Reopening an earlier source search builds the report from its saved extracts without performing another search.

The Deep Research index ranks the saved text. The review identifies relevant passages, missing terms and potential unit differences. Text matches alone cannot establish a claim. Verification replays the saved extracts without contacting either provider. It cannot authenticate a publisher or verify the completeness of a live search.

## Use your own material

For a measurement like the Juniper example, Studio recognizes the register and checks a narrow kind of multi-document measurement claim. It also surfaces related extracts and counterclaims when it cannot compute an answer. The measured path uses a deliberately constrained English record format. Provide separate extracts for each link. Use a unique site name, uppercase instrument and register IDs, and ordered window codes.

| Required role | Example content |
| --- | --- |
| Site log | Northfield meter P47 changed between V1 and V2. |
| Register map | P47 register totals in G71. V1 and V2. |
| Data | CSV with the header `Dataset,Window,Row,kWh` and rows such as `G71,V1,1,12`. Provide both windows, row numbers starting at 1 in each, one nonnegative value per day, and a single unit. |
| Meaning of zero | G71 zero codes count as measured days. Edition 1. |
| Scoped correction | G71 V1 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2. |
| Optional separate legend | G71 quality codes use bulletin Q74. Supply a second extract such as “Q74 considers 0 a valid shutdown in all rows. Edition 1.” |

The engine accepts up to 180 rows. Keep the original header intact. Ambiguity, a missing reference, a malformed correction, an undefined baseline or an unexplained zero can block the numeric conclusion. Controlled joins are sensitive to phrasing. They cannot validate the real identity of a site, detect every ambiguous name, infer dates from a recording or normalize arbitrary units. Inspect the chain and keep originals.

**Discovery.** Under **Add sources → Search library or papers**, local FTS5 searches completed extracts and past findings. Select a match to review it. A prior conclusion is a lead. The external option sends only terms typed in the separate search field to the [Crossref works service](https://www.crossref.org/documentation/retrieve-metadata/rest-api/). The provider receives the query and network metadata. Catalog records link to the DOI. Follow access rules, inspect the original and add a permitted extract separately. There is no automatic upload of the current question, documents or model context. The live check used the public phrase “information retrieval reciprocal rank fusion” and returned [a matching paper](https://doi.org/10.1145/1571941.1572114). Live results are excluded from the benchmark. The adapter limits queries to one per two seconds, caps response size, times out and temporarily caches failure. Public demos have neither private library search nor the catalog route.

**Learning.** A verified coverage correction allows the owner to test the built-in strategy of following an explicit register-to-quality-code reference. The strategy looks up another record only when a linked measurement contains a zero. It never learns that zeros mean missing. The local policy table retains the source run ID, scope, counterexample, qualification record and 30-day expiry. A separate candidate is checked on shutdown, correction, near-ID, missing-link, direct and unrelated controls. The policy cleared 6/6 against 4/6. Removing all zeros failed. Rollback disables subsequent use. No model weights are changed. The candidate is predefined. The qualification outcome determines promotion.

**Maintenance.** Keep exploring registers a local watch for new extracts that mention the dataset. A quiet watch doubles its delay from one minute up to a day. Unchanged hashes are ignored. An ordinary text match remains a lead for review. A separate, versioned local Correction that names the watched register can now trigger a [checked revision](CONTINUITY.md). Idle maintenance tests the enabled strategy again once per day. It shares the local daily time allowance. These paths need the service running. The operator removal command clears the indexed run, source files no longer referenced by any run, attached watches and local policy records. Use [withdrawal](OPERATIONS.md#standing-questions) for exact local copies. Backups and external exports require separate handling.

## What the measurements show

The [protocol](RESEARCH-PROTOCOL.md) defines the gates. The two Juniper visits are development cases. Five other internally labeled cases test transfer. The same snapshots were reused for ablations. **These are engineering checks on a small, known distribution.** They cannot replace a blind independent evaluation.

| Tool path | Supported decisions out of 7 | Required extracts selected out of 30 | Local searches |
| --- | ---: | ---: | ---: |
| No identifier traversal | 1 | 7 | 7 |
| No duplicate-aware ranking | 5 | 21 | 17 |
| Direct identifiers, learned route off | 5 | 26 | 19 |
| Qualified coverage route | 7 | 30 | 21 |
| Qualified route without compression | 7 | 30 | 21 |

The seven include two warranted abstentions. The five transfer cases produced two wins, three ties and no losses for the extra route. A two-sided exact sign test on the two discordant pairs gives p = 0.50. The extra route takes two more searches. Compression saved no context on these short documents. The results do not support a fourfold gain.

Top-three question-only retrieval covered 5/30 required extracts for FTS5, 9/30 for MiniLM and 9/30 for reciprocal rank fusion. The lexical lead index excludes the daily attachment, while the embedding arm includes it. The production controller opens that attachment separately by identifier. This comparison describes the routes, without isolating a ranker's intrinsic quality. Neither top-three method reached the Juniper register. MiniLM remains an evaluation dependency only.

### Historical raw model readings

The controller above computes the answer directly. The reader trial separately asks a model to interpret evidence, cite required IDs and withhold causation. A supported model reading requires all three. A failure on any single criterion fails the row.

| Model and evidence path | Valid JSON and IDs | Correct direction or abstention | All required IDs cited | Supported readings | Input / output tokens | Inference time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SmolLM3, full input | 6/7 | 1/7 | 2/7 | 0/7 | 2,972 / 162 | 4.63 s |
| SmolLM3, fixed top three | 6/7 | 2/7 | 1/7 | 0/7 | 1,407 / 117 | 2.71 s |
| SmolLM3, direct links | 5/7 | 1/7 | 2/7 | 0/7 | 2,647 / 147 | 4.21 s |
| SmolLM3, qualified links | 6/7 | 2/7 | 3/7 | 0/7 | 2,868 / 142 | 4.36 s |
| Olmo 3, full input | 7/7 | 1/7 | 2/7 | 0/7 | 2,916 / 114 | 8.95 s |
| Olmo 3, qualified links | 7/7 | 4/7 | 1/7 | 0/7 | 2,812 / 110 | 8.63 s |

Measured on a 48 GB Apple M4 Pro. Each model stayed loaded for its session. The server used one slot, three threads, seed 17, temperature zero and disabled prompt caching. The table sums inference requests excluding startup. Peak process RSS was 2.35 GB for SmolLM3 and 6.55 GB for Olmo. See [SmolLM3](research-smol.json), [Olmo](research-olmo.json), [unconstrained output](research-smol-unconstrained.json) and [embedding ranks](research-mini.json). Raw model output can include false claims. The evaluator rejects them.

In the [fresh-process comparison](research-cold.json), all 28 SmolLM3 responses matched the corresponding warm-process outputs byte for byte. With qualified links, the seven fresh calls took 7.75 seconds including 3.22 seconds waiting for model startup. The warm batch took 4.36 seconds plus one startup. The OS file cache was left intact.

The first Mac build separately ran the revised fixture with browser requests outside loopback blocked. The optional local reader used 607 input and 22 output tokens, then 641 and 22 on repair. Both attempts inferred a causal rise and failed verification. The two attempts took 13.89 seconds including checkpoint verification and process startup. The checked fallback retained the 4% observed decrease. The benchmark allows one model decision per arm. The product allows one repair, sharing the deadline and a 180-token output ceiling. The initial build started a separate completion process for each call.

The earlier Mac build reused one llama.cpp worker on a private Unix socket. On a repeat of the same fixture, the first response consumed 608 input and 23 output tokens. The repair used 642 and 23. Readiness took 412 ms and 0 ms respectively. The full reading took 2.91 seconds. Both proposed directions still failed validation. The five verified steps again reproduced 34 files. This is a single before-and-after observation with different runtime paths and uncontrolled OS caches. It cannot establish a speed multiplier. The worker unloads after 90 seconds of inactivity or when a periodic check sees less than 512 MiB of free memory. This is a heuristic. Use `OE_TEST_READER=1 npm test` with the local files to exercise reuse and accelerated idle expiry.

## Reproduction

```sh
npm test
npm run example
npm run eval:deep
```

The fast evaluator reads the archived model trials. It rebuilds the FTS index, checks the routes on a fresh index and a warm index for 21 samples each, and writes [deep-results.json](deep-results.json). Timings in that file cover in-process selection and arithmetic. They exclude the durable queue, model and browser. For rendered evidence, start a disposable server with `OE_DATA=.work/research-qa npm start`, install development tools per [operations](OPERATIONS.md), then run `npm run render:research` in a second shell. This exercises two linked visits, archive verification, an accepted strategy, transfer and rollback. The script writes captures, a PDF and example exports. Use a disposable archive.

The historical GGUF harness is preserved at [07dfd2f](https://github.com/MoRohn/OpenExplora/tree/07dfd2f532edc2506ce88f05efdbcc5aa308e5b7/evals). The current [Glimmer evaluation](LEARNING.md) uses a different tokenizer, serving runtime and generation budget. Use `npm run eval:readers` after local setup. Then `npm run eval:deep` scores the recorded Glimmer attempts against the independent source lists, including missed citations. Use `npm run eval:deep -- --history` to add earlier models to that table.

## Research basis and open work

[Search failure diagnosis](https://arxiv.org/abs/2608.01913) and [text ranking](https://arxiv.org/abs/2602.21456) informed the distinction between evidence found and evidence used. Our tiny local collection has different scale and document structure. [Budget control](https://arxiv.org/abs/2605.05701) and [consistent small-model search](https://arxiv.org/abs/2604.04651) motivated fixed search ceilings and a simple deterministic fallback. Their results do not establish performance here.

[Self-evolving search indexes](https://arxiv.org/abs/2609.19656) and [controlled memory](https://arxiv.org/abs/2607.13591) motivated qualification before reuse. The sample is too small to justify an online bandit. [BrowseComp-Plus](https://arxiv.org/abs/2508.06600), [MemoryArena](https://arxiv.org/abs/2602.16313) and [Deep Research Bench II](https://arxiv.org/abs/2601.08536) informed the fixed corpus, return visits and checkable criteria. None of those benchmarks was run.

Remaining work includes independent human labels, larger unseen evidence families, broader semantic extraction, source-specific date and unit reconciliation, automatic rights-aware revision ingestion, fine-grained dependency invalidation across separate runs, external conditional watches and sustained inference testing. The built-in correction flow creates a new snapshot and recomputes the bounded plan. Watches currently cover local evidence only. The transcript is a fixture. Original audio and video interpretation, device-wide offline operation, 8 GB and 16 GB pressure tests and a sustained 24-hour run remain unverified.
