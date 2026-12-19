# Running OpenExplora

## Source checkout

Use a recent Node.js release with built-in SQLite and the permission model. The supported baseline is 24.14. Start from the repository root with `npm start` and open [the local studio](http://127.0.0.1:4331). A single server owns each archive. Keep the local service on loopback and use a trusted machine. Other applications running on that machine may be able to read it.

The default store is `.data/local`. Set `OE_DATA` to a private directory **outside the checkout** to relocate it. Back up the whole directory after quitting, including the SQLite database and content-addressed files. Storage is plaintext. Protect it with the host's account permissions and disk encryption. Never put it under a static web root.

Local plans can use up to ten reviewed extracts of 30,000 characters each. The browser accepts files up to 50 MB. PDF extraction covers at most twelve pages. Office import reads document text, slides or the first worksheet's stored values. Check units, decimals, OCR and omitted material before running. The numeric tests accept simple comma-separated rows. For matched comparisons use ID, group, numeric value and condition. For photometry use consecutive day numbers starting at one, target percent and comparison percent.

Use `PORT` for a different listening port. The archive has a default 900-second UTC daily processing budget, adjustable with `OE_DAILY_SECONDS`. Limits are checked between steps. Low disk space, power and thermal checks can delay work. Idle detection requires macOS. Keep exploring works through the bounded plan until its stopping condition. Add new evidence in a fork. The queue resumes from its last committed observation. A partial step may be repeated.

## Apple silicon

Install Xcode Command Line Tools, a Rust compiler supporting edition 2024, and `rsvg-convert` from librsvg. For example, with Homebrew available, run `brew install rust librsvg`. Quit an existing OpenExplora before rebuilding. The build downloads pinned Node and llama.cpp archives on first use, verifies them and builds a local ad hoc signed app and `dist/OpenExplora-arm64.zip`. This is a development build without Apple notarization.

```sh
OE_APP_DIR="$HOME/Applications" npm run mac
open "$HOME/Applications/OpenExplora.app"
```

The launcher owns the local service at [127.0.0.1:4333](http://127.0.0.1:4333) and stores data under `~/Library/Application Support/OpenExplora/local`. Closing the browser leaves the app running. Quit the app to stop the service. If the port is occupied, quit the other copy first. Use the app menu to reopen the workspace.

The bundled Vision helper provides optional OCR. Source deployments can use Tesseract. For model suggestions in source mode set `OE_LLAMA` to an absolute path to a compatible `llama-completion` executable. The Mac app also bundles a llama.cpp server for model reuse through a private Unix socket. Source builds can set `OE_LLAMA_SERVER` to a compatible binary to enable this path. Prompt caching is disabled. An idle worker exits after 90 seconds. Open **Local only** to install the pinned SmolLM3 checkpoint, resume or import the matching GGUF. Check the [exact bytes and digest](../engine/model.mjs). If verification fails, remove the download and retry. Removing a model leaves the archive intact. A model suggestion needs review. The planner can suggest packing, a numeric comparison or a source review. The menu also permits other methods.

## Separate public demo

Run `npm run demo` for [a loopback demo](http://127.0.0.1:4332). A public archive lives under `.data/public`. Use a separate account and volume for an internet-facing instance. Do not proxy a local archive. A minimal example behind a TLS reverse proxy on the same machine follows.

```sh
OE_DATA=/srv/openexplora-demo OE_ORIGIN=https://demo.example.org PORT=4332 npm run demo
```

Replace the example origin with the exact external origin without a trailing slash. Forward to 127.0.0.1 on that port, preserve the original Host and Origin, use HTTPS, limit request sizes and rate-limit submissions. Keep caches disabled. Set quotas and arrange abuse reporting, moderation, retention and removal before opening access. The built-in one-run cookie and recent-run cap are light controls. They are insufficient for hostile traffic. There is no multi-tenant authentication or moderation service. Demo inputs are public, including unsuccessful outcomes.

To publish a reviewed copy, use **Actions → Prepare public copy** locally. Inspect the entire outgoing JSON, including the question, source locators and passages. Remove identifiers, links and restricted material. Download the input file. In a separate demo session select **Add sources → Open a reviewed input file**, check the plan and publication preview, and confirm reuse. This creates a new public run. Local history and local model prompts stay behind. The demo caps the run at 60 seconds and packing enumeration at six items. Use **Continue on my Mac** and import the JSON locally to extend the result.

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

The native differential test skips when no binary exists. Restart the server after building. `npm run example` starts two temporary servers and replaces the public and replay fixtures. `npm run eval` replaces the timing measurements. Run them on a clean branch and review generated diffs. For the Mac-only optional model trial, place the pinned GGUF files and llama.cpp runtime at the paths in [the harness](../evals/models.mjs) and run `npm run eval:models`.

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
| Target hardware | The development device has 48 GB. On physical 8 GB and 16 GB machines, start a 24-hour queue trial with the same checkpoint. Record latency, memory pressure, swap, disk and throughput. Force interruption, battery changes, sleep and wake. Count missing or duplicated committed work after restart. |
| Offline operation | The reports ran in offline browser contexts. Repeat app launch, import, run, fork, export and verification on an isolated Mac with all network interfaces disabled. Have a second operator repeat from a fresh checkout. |
| Publication | Automated checks exercise isolation, consent, verification, rejected inputs and failure retention. Before hosting, trace requests during the full reviewed-copy flow with canaries in file metadata, private extracts and local prompts. Search all public and downloaded bytes. Test removal and account for every accepted run. |
| Evaluation | Obtain independent human passage labels and fresh unseen tasks. Freeze acceptance margins and run a paired comparison against one-shot inference, fixed retrieval and equal-cost random selection. Include missed objections, cost and peak system memory. Existing synthetic results cannot justify enabling shorter context. |
| People | Recruit five unfamiliar readers, alternate view order, measure comprehension and time to evidence, and ask what becomes public. See the [protocol](EDITORIAL.md). |
| Licensing | Run `npm run audit:open`. Its nonzero status records the exceptions in [OPENNESS.md](OPENNESS.md). Keep this gate separate from test success. |
