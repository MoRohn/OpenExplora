# Carry a question from the web to your Mac

## Try the public experience

Visit [OpenExplora.com](https://openexplora.com) for the public Studio. For an isolated test, run `npm run demo` in a Node 24.14+ checkout and visit [the local rehearsal](http://127.0.0.1:4332). It uses the public rules and a separate local store. No production service is required.

The [web Studio](product/web.png), [mobile web view](product/phone-web.png), Standard and Lite open with the same question box. Choose **Demo** above it for the [Seoul walkthrough](product/demo.png), or go directly to [the local demo page](http://127.0.0.1:4332/#demo). Try **Match open hours** to see what happens when you exclude both Wednesdays. The preview uses the included April log. It creates no record and uses no public run. **Back to Studio** returns to your unfinished question in the same tab.

1. Choose **Try this Exploration** on the Demo page. Look at April's hourly log and choose the hours you want to compare. You can also start with your own supported question and public evidence.
2. Review the question and the plan. Expand the publication preview to see exactly what you will send. Leave here to make changes. Only confirm if the question, extracts and outcomes, including failures, can be public.
3. Inspect the result and the hours behind it. Try another time window, then reset. The exploratory calculation reads the completed record and leaves the published result intact.
4. Save the offline report to read, the evidence bundle to reproduce, or the **.openexplora** file to continue. A [completed example](product/Seoul.openexplora) is available without submitting anything.

![April finding and its limits](product/finding.png)

### How has Seoul’s cycling culture changed the city?

The city’s [early figures](https://english.seoul.go.kr/using-public-bike-becomes-much-easier/) and [ten-year report](https://english.seoul.go.kr/ttareungi-hits-250-million-riders-in-ten-years-as-new-3-hour-pass-launches/) document an expansion from 300 stations in 2016 to roughly 2,800 in 2025. Annual rentals were about 27 times higher in 2024 than in 2016. The network changed, and so did the scale of the service. Rental counts alone cannot establish a change in traffic, safety or emissions.

The hourly observations cover a different period. In the first 14 days of April 2018, nine open weekdays and four open weekend days show two distinct rhythms. From 07:00 to 09:59 the weekday share was 16.2% versus 7.1% on weekends. From 13:00 to 18:59 the shares were 38.1% and 41.2%. Both contrasts survived each of 13 single-day omissions. Try November before explaining why. The two patterns repeat, even though the weekly totals tell a different story.

### What changed the weekly answer?

The first week recorded 105,258 rentals and the second 95,393. The service was marked closed for all of April 11. Dropping the corresponding Wednesday from both sides gives 85,263 and 95,393. That changes a 9.4% fall to an 11.9% rise. Omitting one weekday at a time preserves the rise in five of seven checks. This sensitivity check is descriptive. Weather, holidays and other differences remain uncontrolled. The log counts rentals. It cannot identify unique riders or measure unmet demand.

[Seoul Bike Sharing Demand](https://doi.org/10.24432/C5F62R) by S. Easwaramoorthy (2020), UCI Machine Learning Repository, is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [preparation script](../evals/product/seoul.py) checks the source ZIP digest and reads 8,760 hourly observations from December 2017 through November 2018. We kept the first 14 days of every month with downtime in those days, converted dates to ISO, renamed four fields and omitted other columns. April, May and October are public choices. November is reserved for the follow-up and included openly in the app. Its values are available to readers of the source.

Pair each weekday and hour with the same slot one week later. Include operating hours with zero rentals. Never turn missing coverage into zero demand. A closed hour must have a zero count. Missing rows, contradictory flags and no comparable hours cannot yield a supported direction. The [independent totals](../evals/product/expected.json) cover all hours, mornings from 07 through 09 and evenings from 17 through 19 for each month.

## Choose a Mac edition

OpenExplora **0.1.0 for Apple silicon** has two editions. Build 5 was a locally signed development build. Build 6 uses the [Developer ID release workflow](RELEASE.md). Both ZIPs passed ticket validation, Gatekeeper with quarantine set and offline tests in a fresh Library. This release proceeded with a documented exception for the separate macOS account test, which remains unverified. The source build still uses an ad hoc signature by default. Distribute only archives that pass notarization, ticket validation, Gatekeeper and a clean-account installation check. Do not override macOS protections. Both editions contain their own model, runtime, checker and study data. Neither needs a second weight download or a cloud model account.

| Edition | Included reader | Limits |
| --- | --- | --- |
| Standard, 18.39 GB ZIP | [Meta Muse Glimmer 1.5 30B](https://dev.meta.ai/docs/muse-glimmer/muse-inference), Metal INT4, text and vision | Requires macOS 26.2+ and at least 24 GiB to enable Glimmer. Context is 8,192 below 48 GiB and 16,384 from 48 GiB. |
| Lite, 5.30 GB ZIP | [Google Gemma 4 E4B IT QAT Q4_0](https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf), llama.cpp | Text proposals with a 3,072-token context. No Gemma vision or Glimmer training. Lower-memory hardware trials are pending. |

Allow space for both the ZIP and expanded app, plus your archive. The only physical configuration checked here is an M4 Pro with 48 GiB on macOS 26.2. Standard uses Glimmer as its primary reader. Lite shows **Lite** beside OpenExplora and uses the instruction-tuned Gemma variant. If model review is skipped, runs out of time or cannot supply a checked reading, inspect the method and its limits. Supported computations and verification work independently. See [model terms and learning](LEARNING.md) and [notices](../NOTICE).

### Open, keep and recover a question

Download an edition from **Get the Mac app** on [OpenExplora.com](https://openexplora.com). Compare `shasum -a 256` for your ZIP with its [published digest](../deploy/mac-release.json), expand the ZIP and put the app in Applications. Open one edition at a time. The launcher opens your browser on the Mac. Use **Ask a question**, **Demo** or **Open Exploration**. If opening a file from Finder is unavailable, use the picker.

![Verified import and private next test](product/import.png)

The file carries the original question, plan, evidence, observations, limitations, identifiers and verification material. Replaying it checks internal consistency against installed procedures. A digest alone cannot authenticate the publisher. The original stays unchanged. Reopening the same file finds its local copy. Only after your review does a private follow-up run with new permissions. Import grants no training, publication, external retrieval or recurring work.

Try November. The April reversal fails to repeat. There are 96 comparable hours, with rentals falling from 83,432 to 58,569. Review the [linked local example](product/November.json) made with public data. **Keep exploring** gives the question a standing instruction. Review its limits, add corrections against the exact earlier source and reopen **Library → Since your last visit** to compare versions. A duplicate does not count twice. Pause to defer work or stop the directive to end it. A waiting question needs compatible evidence.

![Comparing the old answer with the correction](product/changes.png)

Closing a browser tab leaves the service running. Quit OpenExplora to stop it. Open at Login requires a separate choice. The two editions share the plaintext archive in `~/Library/Application Support/OpenExplora/local`. Before changing editions or updating, quit and back up the whole OpenExplora support directory. Replace the app, reopen and check the Library. To recover, quit and restore a known-good app with its matching backup. Removing the app removes its bundled weights and leaves the separate archive. Keep that directory private. See [operations](OPERATIONS.md) for source installs, recovery and removal.

### What the local checks cover

- **Annual forecasts.** Choose All examples → Replay the annual forecast audit. The installed checker validates the external snapshot, the split, source credits and the frozen v2 checkpoint. Save the observations and scores to inspect the 6,393 ten-year windows. Only four of 15 indicators improved on both losses. This command replays the external evaluation. Training, seed selection and confidence intervals remain separate command-line steps.
- **Classification.** Ask about nearest neighbors. Supply two simple CSV tables with headers `Class,x,y,z` and `Sample,x,y,z`. Use 3–32 identically ordered numeric features and up to 500 rows per file. Keep test labels separate. The report shows predictions using the first two features and all features, with ties resolved by the earliest training row. Compare the exported predictions with the hidden labels before judging accuracy.
- **Source review.** Review each worksheet for amendments. Tables with ambiguous delimiters, merged cells, formulas or unsupported formatting require manual review. A date shown next to a serial uses the workbook epoch. Make a separate transcript for image-only pages. Oversized text is refused so a late correction cannot be silently cut off.
- **Privacy.** Save question is opt-in and lasts up to 30 minutes in the tab. It does not save attachments. Derived public copies start blank. Enter the cleared excerpts, review credit and permission for each, then check the exact file. Saving that file does not publish it. A manual review cannot establish that all upstream permissions have been granted.
- **Recovery.** The Studio rejects a second writer and unknown newer Library schemas. If the Library is already open, quit the other edition and let its reader close. For a newer schema, use the matching app or restore an older stopped backup. Never reopen a migrated Library with an older app. An original linked measurement opens as a checked, read-only inspection. Return to its source Library to resume work.

## Build and check the editions

For maintainers on a compatible Mac, use a clean checkout, the [Mac build tools](OPERATIONS.md#apple-silicon), Python 3, Chrome, Node 24 and a local APFS staging volume with ample free space. The following downloads both models for packaging. Keep staging files outside the checkout. Review model terms before distribution. The build checks weight hashes, assembles the runtime, checks nested code and writes a SHA-256 file alongside each ZIP.

```sh
npm ci --ignore-scripts
npm run build
unset OE_APP_DIR
npm run mac
export STAGE="$(mktemp -d)"
export MUSE="$STAGE/muse"
node --input-type=module -e "import {bootstrap} from './engine/mac-setup.mjs';await bootstrap(process.env.MUSE).install()"
curl -fL 'https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/raw/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9/USAGE_POLICY.md' -o "$MUSE/usage.txt"
curl -fL -C - 'https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf/resolve/4b4a2c1d584be7264f87aac328a1bc739ce81b6c/gemma-4-E4B_q4_0-it.gguf' -o "$STAGE/gemma-4-E4B_q4_0-it.gguf"
python3 mac/edition.py standard "$MUSE" dist/editions
python3 mac/edition.py lite "$STAGE/gemma-4-E4B_q4_0-it.gguf" dist/editions
(cd dist/editions && shasum -a 256 -c *.sha256)
node evals/product/readers.mjs dist/editions "$STAGE/test" docs/product/Seoul.openexplora
```

## Public service

To rehearse with the two local builds after checking their digests, run the command below. Omit `OE_MAC_EDITIONS` to withhold the downloads. Use only a directory containing the reviewed archives and checksum files.

```sh
OE_DATA="$STAGE/public-demo" OE_MAC_EDITIONS="$PWD/dist/editions" node --max-old-space-size=128 server.mjs --public
```

The server accepts one publication per session with a 256 KiB request ceiling. A receipt ties retries to the same owner, ticket and inputs. Across sessions it admits up to 12 per minute, four unfinished jobs including one executing, and 1,000 active receipts. The 60-second budget includes queue wait. Step workers have a 96 MiB old-space setting and a ten-second attempt limit. After three interrupted attempts the job stops. The public path has no model or external research fetch. Reports flag publications for manual review, even after receipts retire. Operators should check flagged publications, assess requests and follow the [takedown procedure](OPERATIONS.md#separate-public-demo). Owners can withdraw a run. Copies already downloaded can persist.

Publications stay searchable until deleted after 90 days without a view or other activity. Search by question or finding, page through results and bookmark the result link. Withdraw in the publishing session or use Report publication to request removal. Only admission counters expire after 24 hours, checked every 15 seconds. Backups, logs and released filesystem space need separate policies. The database admission checks at 512 MiB and 1 GB free space do not impose volume quotas. Before launch, provision a dedicated volume with quotas, enforce edge limits, test moderation and backups, and measure the actual deployment. The [isolated Compose configuration](../deploy/compose.yaml) is a proposed rehearsal target. Never attach the Mac store or credentials. See the [trial results](product/REPORT.md).

## Independent comparison

A second-domain trial uses [palmerpenguins](https://allisonhorst.github.io/palmerpenguins/) by Allison Horst, Alison Hill and Kristen Gorman (2020), Palmer Station LTER, CC0. The [script](../evals/product/penguins.py) keeps 146 Adélie observations with recorded sex and mass, assigns source row numbers and uses island as the grouping condition. The [report](product/REPORT.md) compares the pooled mass difference with each island separately.

## What changes in Deep dive

Quick check verifies the main comparison. Deep dive reserves more time and can test additional omissions. For at least four complete pairs it checks every combination of two missing pairs, reports how often the direction changes and shows the lowest and highest estimates. For a matched comparison with several conditions it drops one condition at a time and recalculates the equal-weight gap. These checks use the same evidence. They cannot establish causation or replace a fresh study.

New plans record these checks as `omission/1`. The downloadable checker verifies the sensitivity analysis, including the sign and units. Earlier records keep their original calculation. Use the current reader to import new plans. Edits to a named example table show which original row identifiers are absent before publication. A missing measurement is never filled from the example.
