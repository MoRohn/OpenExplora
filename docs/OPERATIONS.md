# Running OpenExplora

## Source checkout

Use a recent Node.js release with built-in SQLite and the permission model. The supported baseline is 24.14. Start from the repository root with `npm start` and open [the local studio](http://127.0.0.1:4331). A single server owns each archive. Keep the local service on loopback and use a trusted machine. Other applications running on that machine may be able to read it.

The default store is `.data/local`. Set `OE_DATA` to a private directory **outside the checkout** to relocate it. Back up the whole directory after quitting, including the SQLite database and content-addressed files. Storage is plaintext. Protect it with the host's account permissions and disk encryption. Never put it under a static web root.

Local plans can use up to ten reviewed extracts of 30,000 characters each. The browser accepts files up to 50 MB. PDF extraction reads up to 100 pages. Longer files and extracts over 30,000 characters require a smaller selection. Include amendments in the selection. Office import reads document text, slides or the first worksheet's stored values. Check units, decimals, OCR and omitted material before running. The numeric tests accept simple comma-separated rows. For matched comparisons use ID, group, numeric value and condition. For photometry use consecutive day numbers starting at one, target percent and comparison percent.

Use `PORT` for a different listening port. The archive has a default 900-second UTC daily processing budget, adjustable with `OE_DAILY_SECONDS`. The queue checks the allowance between steps. Low disk space, battery use and limited thermal headroom can delay work.

## Pre-publication data lookups

Deep dive can request a compatible table at the same-origin `POST /api/measurements` endpoint. Production runs the stateless `catalog` service from the same verified image. It shares only the internal network with the archive and has a separate outbound network, no published port, no volume, no operator credentials and a 256 MiB limit. The archive has only the internal network. Local source builds perform the approved lookup in the same server. Execution and replay workers have no network permission.

Structured recovery runs independently of literature search. The server searches the Our World in Data index locally and requests only matching chart paths and numeric variable IDs from `ourworldindata.org` and `api.ourworldindata.org` with a 5 MB limit per response. For a compatible indicator with a CC BY producer file, the service can stream a yearly CSV from `files.ember-energy.org` (22 MB per response). It accepts one file migration notice within the approved paths, verifies country codes, years, fields and units, and retains only the matching observations. Cuban bulletin lookup sends only calendar, directory and national grid terms and pagination IDs to approved public channels on `t.me`. When the initial pages are incomplete, the service checks the latest directory post returned by the utility search for links to at least three known channels. It checks the additional destinations against a reviewed list, constructs the queries locally and saves the directory link with each discovered bulletin. The limits are two index pages per initial channel, one directory request, one search per listed additional channel and 24 refinements. The refinement budget includes paging back from later dated posts, up to five pages per search. A channel rate limit stops channel requests. No login, private channel or user-provided URL is supported.

Only reviewed terms are accepted. Requests use fixed HTTPS origins and validated paths, reject redirects and stop at 82 requests, 650 MB of decoded data or three minutes per lookup. The largest jobs stream IRS indexes and read individual ZIP ranges. The service accepts up to three concurrent jobs, 12 starts per minute and one new filing scan per three minutes. Identical lookups share work. A five-minute memory cache holds up to eight extracted public datasets keyed by a digest. The catalog stores no drafts or source archives. A canceled preview cannot publish anything. An already started shared lookup can finish within its limits. These lookups cannot create records or waive publication limits.

## Standing questions

Studio infers the check from the question and source structure. Editing either refreshes the explanation. If two different priorities would change the answer, choose which matters most. You can change the direction without changing the evidence.

| Direction | What happens locally |
| --- | --- |
| Quick check | Run once with a 30-second allowance. Glimmer starts off for this option. |
| Deep dive | Run once with a 90-second allowance. Highlight a sensitivity check where supported. Glimmer leads by default when available. |
| Keep exploring | Start with the deeper review. Revisit the question when related local evidence arrives and check for changes hourly. Background work on the Mac requires AC power and thermal headroom. |

The public preview offers the two single runs and caps them at 60 seconds. Choose **Work while idle** under **Keep exploring** to wait for inactivity as well as power and thermal headroom. These allowances apply to a run, including its model review. Independent verification applies at every depth.

In **Library → Since your last visit**, open the question and expand **History and controls**. Pause is reversible. Stop ends that directive. A completed experiment can belong to a sleeping question. Quit stops the Mac service. During sleep and downtime no work is promised. A restart resumes from the last committed observation. Each question has up to eight accepted revisions with a cumulative worker allowance of eight times the reviewed run limit. A single run still has at most eight steps. Interrupted work can be retried after a 30-second lease, up to three failed or expired attempts per step. A lost attempt is conservatively charged up to ten seconds. These wall-time budgets are admission checks. A step or manual download already in progress can exceed the remaining allowance.

**Connecting a table.** The local service can infer relationships across reviewed extracts. See [matching limits](CONTINUITY.md#connections-without-a-collection-tag). Use explicit versions to track a series of updates. In the source editor, expand **Connect records across Explorations**. Assign a role, batch, facility, period, key namespace, measurement heading including unit, and positive edition. Match these fields and the first column name exactly across tables. Start with one measurement extract. A condition or correction can arrive in a different Exploration. See the [format and safeguards](CONTINUITY.md). No background web retrieval or model is required. Unsupported questions wait for a compatible operator or a user fork.

**Upgrade.** Quit the service and back up the whole store first. Start the new service normally. It adds SQLite tables in place and verifies older records one at a time between jobs. Previous completed repeating runs enter the new scheduler paused. Review before resuming. The Library shows coverage across the entire store, even when it displays only 100 results. Imported packages do not create recurring directives. Damaged records remain in the database for recovery and stay out of the search results.

**Recovery.** With the service stopped, use the same `OE_DATA` parent as before. The default source store needs no environment variable. Rebuild from the original records with `node server.mjs --reindex`. This preserves decisions, attempts and accepted revisions. If the daily allowance runs out, normal startup continues pending verification. Restore a known-good backup into a separate private directory before inspecting quarantined records or reverting the application.

**Removal and withdrawal.** With the service stopped, `node server.mjs --remove RUN_ID` deletes that run and its linked descendants. Explicitly withdrawing local sources with `node server.mjs --withdraw RUN_ID` also removes exact copies and their derivatives, blocks future intake of those exact source texts and pauses affected questions. Finish backfill first. Review the affected scope and back up before either destructive command. Byte-level matching cannot recognize paraphrases or edited copies. Handle backups, shared packages and external copies separately.

## Apple silicon

For the model-inclusive **Standard** and **Lite** apps, follow the [installation and recovery guide](PRODUCT.md). Both include the reader for that edition. The smaller core development build below is the staging app used to assemble the two editions.

Install Xcode Command Line Tools, a Rust compiler supporting edition 2024, and `rsvg-convert` from librsvg. For example, with Homebrew available, run `brew install rust librsvg`. Quit an existing OpenExplora before rebuilding. The build downloads a pinned Node archive on first use, verifies it and builds a local ad hoc signed app and `dist/OpenExplora-arm64.zip`. This is a development build without Apple notarization.

```sh
OE_APP_DIR="$HOME/Applications" npm run mac
open "$HOME/Applications/OpenExplora.app"
```

The launcher owns the local service at [127.0.0.1:4333](http://127.0.0.1:4333) and stores data under `~/Library/Application Support/OpenExplora/local`. Closing the browser leaves the app running. Quit the app to stop the service. If the port is occupied, quit the other copy first. Use the app menu to reopen the workspace. On macOS 13 or later, **Open at Login** is opt-in. Approve it in System Settings if prompted. Uncheck it to disable login startup. This setting does not override paused or stopped directives.

The bundled Vision helper provides optional OCR. Source deployments can use Tesseract. The local model path uses [Muse Glimmer 1.5](LEARNING.md). In the core build, open **Local only → Download or resume**. The setup retrieves a checksum-pinned copy of uv and a managed Python environment after confirmation. A source checkout uses `.data/muse` unless you set `OE_MUSE_HOME` to a dedicated installation directory. The Mac app uses `~/Library/Application Support/OpenExplora/muse`. Removal deletes the two pinned weight files and partial downloads in that directory. Existing records, older checkpoints and the Python environment remain. For an offline transfer, copy the two matching files under the [revision](../learning/bases.json) directory and install the pinned Python packages from a local cache. Keep the executable environment under your account’s control.

Open **Local workspace → Model details and usage** to check the revision and terms. **Check model** reloads the pinned local files and runs a small capability check. In a result, open **Review method** for participation, then **Recorded inputs and performance** for source indices, calls, token counts and time. See [Glimmer diagnostics](GLIMMER.md) for recovery, verification and removal.

## OpenExplora Covenant

Choose **Covenant** in Studio or open it from **Help**. It opens in a separate tab so work in progress stays in place. Both the Mac app and the public demo serve the [same page](../web/covenant/index.html) at `/covenant/`. The page needs no API, archive, model or external assets. JavaScript only enables **Print or save PDF**.

For the future public site, run `npm run build:covenant`. The archive `dist/OpenExplora-Covenant-site.zip` contains the page, artwork, shared brand files, font and font notices. Preserve those paths under the site root and link to `/covenant/` from the homepage. The wordmark links back to that root. This build does not publish anything.

## Separate public demo

Run `npm run demo` for [a loopback demo](http://127.0.0.1:4332). A public archive lives under `.data/public`. Use a separate account and volume for an internet-facing instance. Do not proxy a local archive. A minimal example behind a TLS reverse proxy on the same machine follows.

```sh
OE_DATA=/srv/openexplora-demo OE_ORIGIN=https://demo.example.org PORT=4332 npm run demo
```

Replace the example origin with the exact external origin without a trailing slash. Forward to 127.0.0.1 on that port, preserve the original Host and Origin, use HTTPS, limit request sizes and rate-limit submissions. Keep caches disabled. Set quotas and arrange abuse reporting, moderation, retention and removal before opening access. The server limits admissions across cookies, keeps retry receipts, accepts reports and deletes public Explorations and their unshared evidence after 90 days without a view or other activity. The 24-hour counter window is separate from the one-publication browser session. Authors can withdraw in that session. Anyone can use Report publication on the result to request removal. See the [public limits and operating checks](PRODUCT.md#public-service). They are insufficient for hostile traffic. There is no multi-tenant authentication or moderation service. Demo inputs are public, including unsuccessful outcomes.

To publish a reviewed copy, use **Actions → Prepare public copy** locally. Inspect the entire outgoing JSON, including the question, source locators and passages. Remove identifiers, links and restricted material. Download the input file. In a separate demo session select **Add sources → Open a reviewed input file**, check the plan and publication preview, and confirm reuse. This creates a new public run. Local history and local model prompts stay behind. The demo caps the run at 60 seconds and packing enumeration at six items. Use **Continue on my Mac** and **Open Exploration** to check the downloaded file privately.

For a takedown, stop the demo, record the request privately and run `OE_DATA=/srv/openexplora-demo node server.mjs --public --remove RUN_ID` with the correct ID and store. Restart and confirm the record is unavailable. Apply the retention policy to backups. Already downloaded copies cannot be recalled.

## Native computation and development

```sh
npm run verify
npm test
npm run kernel
npm test
npm run example
npm run eval
```

The native differential test skips when no binary exists. Restart the server after building. `npm run example` starts two temporary servers and replaces the public and replay fixtures. `npm run eval` replaces the timing measurements. Run them on a clean branch and review generated diffs. For local text and image tests see [the Mac learning guide](LEARNING.md). Historical GGUF measurements remain available for comparison.

For Rattle use an x86-64 Linux host with AVX2, sufficient memory for the upstream bootstrap, Git, Rustup and Bazel. Read the [pinned upstream instructions](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle) before running the bootstrap. Run `npm run rattle` to build and test both modes, then `OE_KERNEL="$PWD/.work/oe-rattle" npm test`. Only after both succeed use the same environment variable with `npm start`. The Rust build is the measured path on Apple silicon. Rattle compatibility and formal verification remain unconfirmed.

For UI work, install development dependencies with `npm ci --ignore-scripts`. Run `npm run build` to regenerate the local vendor directory. With Chrome and FFmpeg with libx264 installed, start a disposable server via `OE_DATA=.work/qa npm start`. In a second shell run the following from the same checkout.

```sh
mkdir -p .work
node tools/render.mjs before
node tools/render.mjs
node tools/media.mjs
node tools/check-exports.mjs
node tools/inventory.mjs
```

The render tools write to tracked examples and captures. Use only locally generated archives in the export check. Review the axe output and inspect the renders. The [editorial notes](EDITORIAL.md) explain how the previous view is reproduced.

## Release checks

| Check | Current evidence and remaining procedure |
| --- | --- |
| Calculations | Test the archived public and local records, run the suite with and without Rust, alter a source or draft, and require verification to fail. The export checks replay three ZIPs, open their reports in offline Chrome contexts and test two local forks. |
| Target hardware | The development device has 48 GB. Exercise the deterministic core on 8 and 16 GB machines. Run the Glimmer queue trial on an Apple silicon Mac with sufficient memory for its 17.95 GB export. Record latency, memory pressure, swap, disk and throughput. Force interruption, battery changes, sleep and wake. Count missing or duplicated committed work after restart. |
| Offline operation | The reports ran in offline browser contexts. Repeat app launch, import, run, fork, export and verification on an isolated Mac with all network interfaces disabled. Have a second operator repeat from a fresh checkout. |
| Publication | Automated checks exercise isolation, consent, verification, rejected inputs and failure retention. Before hosting, trace requests during the full reviewed-copy flow with canaries in file metadata, private extracts and local prompts. Search all public and downloaded bytes. Test removal and account for every accepted run. |
| Evaluation | Obtain independent human passage labels and fresh unseen tasks. Freeze acceptance margins and run a paired comparison against one-shot inference, fixed retrieval and equal-cost random selection. Include missed objections, cost and peak system memory. Existing synthetic results cannot justify enabling shorter context. |
| First use | Check consent, keyboard focus, evidence navigation, save and recovery on fresh profiles. See [accessibility checks](ACCESSIBILITY.md). |
| Licensing | Run `npm run audit:open`. Its nonzero status records the exceptions in [OPENNESS.md](OPENNESS.md). Keep this gate separate from test success. |

### Private archive search

The local service adds derived SQLite tables on first use. Back up the stopped profile before upgrading. Old records remain the originals. Search waits for verified index coverage. In **Search Library**, expand any source to read its locator, inspect the parent Exploration or exclude that source from search. Exclusion is by content digest. It leaves saved answers and independent learning permissions intact. Use the learning panel to exclude training data and the documented withdrawal command to remove a source and dependent results.

With the service stopped, point `OE_DATA` at the same profile root used for launch. Run `node server.mjs --disable-memory` to suspend archive search and discard its derived spans, vectors, search cache and trial prefixes. Dependencies, exclusions, historical traces and source records survive. Run `node server.mjs --reindex` to rebuild and resume. Reindex invalidates outstanding search previews. If the daily budget runs out, keep Studio running to continue on the next eligible day. Restore a pre-upgrade backup in an isolated directory to test the older release. Keep newer withdrawals in force. Never reconnect a stale backup to the active archive.

The private prefix is experimental. Enable local learning, revisit the same collection and confirm training rights before requesting a build. Pause cancels this trial and clears its prefix. A paused foreground Exploration requires a fresh review if the supporting evidence changed. See [the protocol and measurements](MEMORY.md).

## Recover a public Exploration

The public service takes an exclusive writer lock. After a restart it accounts for interrupted work once, capped at the reserved worker ceiling, and resumes from the last committed step if time remains. A worker killed by a signal gets one automatic retry per step. Repeated interruptions have a three-attempt ceiling. Each attempt uses the original receipt, evidence and deadline. A failed check, invalid evidence or an expired allowance cannot be changed into a verified finding. Save the partial record and use **Report publication** if an attempt ends without a result.

For an isolated rehearsal, point `OE_DATA` at the disposable public store. Request `GET /healthz` and compare the returned revision with the approved build. The endpoint returns no session data. Use `node tools/public-status.mjs` with the same store to inspect outstanding reports, failures and work in progress. Add `--check` for a nonzero exit on reports, failed jobs or jobs waiting over a minute. This is an operator command, never a public endpoint. The reference on a failed result is its public record ID. A report flag stays set until removal. Server warning events include only the event, public reference and time. Do not log bodies, cookies, extracts or search text at the proxy.

Before opening access, assign a responder for this queue, route failed checks to that responder and rehearse acknowledgment and takedown. Use the removal procedure above. Restore only into an isolated service. Reconcile newer removals against the operator log and the publication IDs missing from the current runs table before any restored store is served. Never restore withdrawn content. Keep the removal log separate from snapshots. Keep a matching runtime and schema with backups. An older verifier may reject newer plans. Do not restore a new archive into an incompatible release. Rehearse with four waiting jobs, a 16-request burst and another admission after one minute. The Compose configuration reserves a single CPU and 1 GiB of memory. Results on the development Mac cannot establish production capacity.

## Isolated qualification

Run these commands in a clean checkout with Node 24, dependencies installed, Chrome and a local Docker daemon. Use a new private results directory.

```sh
umask 077
results=$(mktemp -d)
npm run audit:public
node --test tests/release.test.mjs
node evals/qualification/privacy.mjs "$results/privacy.json"
node evals/qualification/linux.mjs "$results/linux.json"
```

The privacy check uses two new local Libraries and one temporary public archive. It creates three generations of synthetic private work, requires explicit rights and preview confirmation, then checks the public download, import, fork and training exclusions. Each browser context restricts requests to its own loopback origin. Browser observations alone cannot attest to process-wide traffic.

The Linux check builds for amd64 and starts a non-root server with no external networking or published ports, a read-only root, one CPU, 1 GiB memory and a 64-process limit. Docker may download the pinned base during build. It uses disposable volumes and exercises admission, refusals, rate recovery, alert handling, backup verification, removal and an abrupt restart. It deletes its test containers, anonymous volumes and temporary image. Do not substitute the production store. Apple silicon runs the x86 image under translation. Repeat capacity tests on the intended hardware before predicting launch capacity.

Local compute reports can reconcile the sum of `attempts.ms` and `activity.ms` with `usage.ms` on a new Library. The activity table records work outside engine steps. A hashed request ticket groups review attempts, and a hashed window identifier groups training retries. An interrupted activity with unknown elapsed time has a null duration and must be reported as a measurement gap. Accounting covers compute allowances, not total CPU time or every HTTP operation. On existing Libraries use a starting balance for charges predating the journal.

For the public pilot, see [capacity measurements, incident response and recovery](RELIABILITY.md).

### Public archive retention and removal after 90 idle days

Before upgrading schema 1 or 2, take a verified snapshot and check the terms under which existing records were submitted. The earlier Web notice promised removal after 24 hours. Stop the switch if any such records remain and resolve permissions first. The hosted upgrade checks this after draining. Schema 3 preserves IDs, evidence, dates and ownership. Earlier binaries refuse to open it. Roll forward after a failed initial migration. Subsequent switches may roll back to another schema 3 build. Use the matching snapshot tool and restore only into an empty, isolated directory. With the public service stopped, rebuild the derived search index with `OE_DATA=/srv/openexplora-demo node server.mjs --public --reindex`. Never point this at a private Library.

Startup and a 15-second timer remove records at 90 days since publication or last activity. Migration starts one full window for existing approved records. Opening a result, starting replay, opening Outputs, continuing on Mac, saving the portable record, successful verification and the first report count. Search, automatic status polling, index rebuilds and offline work do not. No viewer identity is needed. All publishers share one rule. Removal drops the record, search entry, retry proof and unshared evidence files. SQLite reuses freed pages. A minimal tombstone prevents reuse of the session or collection slot. Reconcile removals and the latest activity timestamps before restoring an isolated backup. Never serve an older snapshot directly.

For a reviewed collection only, the host operator may provision a mode 0600 file named `collection.json` in the public data directory. Set `owner` to the SHA-256 of the existing browser session cookie value, `expires` to a UTC millisecond timestamp within 24 hours, and `questions` to at most ten SHA-256 digests of exact questions. Use the same browser and review every Deep dive with evidence. Remove the file after the batch. Each digest is single-use. This grants no additional capacity or retention privileges. Never log or share the session cookie.
