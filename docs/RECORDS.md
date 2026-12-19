# How to inspect an Exploration

Download a [public record](../examples/public.json) and its [local continuation](../examples/replay.json). The second preserves observations, links back to the public ID and records the imported revision. Its own ID, runtime metadata and checksum differ. The example HTML, Markdown, SVG and ZIP files were rendered from separate local runs of the same fixtures, so those identifiers differ too. The published cases use synthetic material and the project's own experiment logs. The word “local” describes where a run happened.

## Reading order

Start with the question and finding. Select a colored block, a measured row or an underlined claim where available to inspect evidence. The in-app side panel provides a link and an HTML excerpt. Escape returns to the reading position. The standalone report uses ordinary internal anchors and expandable rows. Its diagrams and film stills remain readable without scripts.

The sensitivity comparison reuses observations after the experiment. For example, the star's original 99% cutoff governs its prediction. The later sweep counts how many apparent dips coincide as that threshold changes. These exploratory comparisons cannot serve as another independent evaluation. Fresh observations are required before adopting a newly selected rule.

## What travels

| File or field | Contents and scope |
| --- | --- |
| `record.json` | An `openexplora/1` envelope. The SHA-256 covers the UTF-8 bytes of the JSON serialization of `record` in stored key order. |
| `record.sources` | Text, display labels, kind, locator and per-text hashes. No binary originals. A transcription error can survive replay. |
| `record.steps` | Each observation, its predecessor, next decision, artifact and usage. Timing and environment metadata describe the original execution. Replays check calculations, without requiring identical timing. |
| `story` | An `exploration/1` projection with evidence IDs, context, scope, visibility, rights notes and any timed cues. |
| `challenge` | A `sensitivity/1` projection with settings, values, calculations and evidence references, or null when the evidence cannot support a comparison. |
| `index.html`, `finding.md`, `comparison.svg` | Readable editions. Keep the original files and edit copies. A modified draft will fail the original manifest check. |
| `timeline.csv`, `sensitivity.csv`, `evidence/` | Decision rows, applicable post-run checks and individual evidence notes. CSV strings that resemble formulas receive a leading apostrophe. The original values remain in JSON. |
| `prediction.json` | Discovery only. Local commitments and their digests, including any later revision. Anyone with write access can replace a timestamp. |
| `detection.csv`, `paired.csv`, `box-cost.csv` | Where applicable, distinct detections versus total hits, paired error counts and the absolute box counts behind a change in the optimum. |
| `manifest.json`, `verify.mjs` | File hashes and a runnable checker with the required local source. Hashes detect changes relative to the manifest. A party able to replace the entire bundle can replace the hashes too. |

## Reproduce a trusted export

For **your own export**, unzip it and run this command in its root with Node 24.14 or later.

```sh
node --permission --allow-fs-read=. verify.mjs
```

The checker reads the manifest, verifies the record, reruns the decisions and compares regenerated editions to the files. The checker uses the same editorial code. An independently implemented algorithm checks the packing optimum. Other methods use deterministic replay, which can repeat a systematic error.

For **someone else's export**, inspect the data using a trusted OpenExplora checkout with `npm run verify -- /path/to/record.json`. Do not run their checker. The data-only command checks the submitted record and any included projections. It does not check neighboring HTML, CSV or media files. If a projection has changed across versions, use the matching trusted software version. A checksum is not a digital signature.
