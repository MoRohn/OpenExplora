# How to inspect an Exploration

Download a [public record](../examples/public.json) and its [local continuation](../examples/replay.json). The second preserves observations, links back to the public ID and records the imported revision. Its own ID, runtime metadata and checksum differ. The example HTML, Markdown, SVG and ZIP files were rendered from separate local runs of the same fixtures, so those identifiers differ too. The published cases use synthetic material and the project's own experiment logs. The word “local” describes where a run happened.

## Reading order

Start with the question and finding. Select a colored block, a measured row or an underlined claim where available to inspect evidence. The in-app side panel provides a link and an HTML excerpt. Escape returns to the reading position. The standalone report uses ordinary internal anchors and expandable rows. Its diagrams and film stills remain readable without scripts.

The sensitivity comparison reuses observations after the experiment. For example, the star's original 99% cutoff governs its prediction. The later sweep counts how many apparent dips coincide as that threshold changes. These exploratory comparisons cannot serve as another independent evaluation. Fresh observations are required before adopting a newly selected rule.

## What travels

| File or field | Contents and scope |
| --- | --- |
| `record.json` | [Experimental procedures](PROCEDURES.md) use `openexplora/4`. Local automatic register and forecast [studies](INTEGRATED.md) use `openexplora/5`. Other new decisions use `openexplora/3`. Legacy ordinary and assembled results retain `openexplora/1` and `openexplora/2` respectively. The SHA-256 covers the UTF-8 bytes of the JSON serialization of `record` in stored key order. |
| `study.json` | Version 5. The decision, alternatives, source revisions, checks, contrast, numerical derivations and review costs. Includes the local project note. Share only the separate reviewed input copy after checking its contents. |
| `series/1` | Explicit same-series replacement. The bundle carries the previous source and new snapshot. A live archive additionally verifies the prior record hash and correction source. Export both runs to reproduce both narratives. |
| `record.sources` | Text, display labels, kind, locator and per-text hashes. No binary originals. A transcription error can survive replay. |
| `record.steps` | Each observation, its predecessor, next decision, artifact and usage. Timing and environment metadata describe the original execution. Replays check calculations, without requiring identical timing. |
| `story` | An `exploration/1` projection with evidence IDs, context, scope, visibility, rights notes and any timed cues. |
| `challenge` | A `sensitivity/1` projection with settings, values, calculations and evidence references, or null when the evidence cannot support a comparison. |
| `index.html`, `finding.md`, `comparison.svg` | Readable editions. Keep the original files and edit copies. A modified draft will fail the original manifest check. |
| `timeline.csv`, `sensitivity.csv`, `evidence/` | Decision rows, applicable post-run checks and individual evidence notes. CSV strings that resemble formulas receive a leading apostrophe. The original values remain in JSON. |
| `assembly.json`, `joined.csv` | Versioned links, source snapshots and the comparison table when applicable. Row numbers include the header as row 1. The original run ID and revision digest identify the predecessor independently of a fork. |
| `decision.json` | Reviewed objective, comparison, limitation and proposed action. Scheduling and placement exports include reusable CSV files. |
| `connection/1` | Inferred source lineage. Reconstruct the source match and derived table or passage selection. Archive checks additionally require the referenced runs. Inference cannot prove population identity. |
| `prediction.json` | Discovery only. Local commitments and their digests, including any later revision. Anyone with write access can replace a timestamp. |
| `detection.csv`, `paired.csv`, `box-cost.csv` | Where applicable, distinct detections versus total hits, paired error counts and the absolute box counts behind a change in the optimum. |
| `manifest.json`, `verify.mjs` | File hashes and a runnable checker with the required local source. Hashes detect changes relative to the manifest. A party able to replace the entire bundle can replace the hashes too. |

## Replaying a revision

A many-source record retains its own bounded steps. The checker reconstructs the submitted table from its source editions, checks one-to-one keys, independently looks up the original cells and recomputes the group means. It replays the same eight-step maximum as before. The register recipe checks its ordered source snapshots and replays the register calculation.

**Verify inputs** also checks the links against the live local archive for native records. Imported copies can check their embedded data. Offline checks cannot establish whether a different source was omitted, whether a timestamp is authentic or whether a newer edition has since appeared. Check the Library for later revisions. The original export never changes.

## Reproduce a trusted export

For **your own export**, unzip it and run this command in its root with Node 24.14 or later.

```sh
node --permission --allow-fs-read=. verify.mjs
```

The checker reads the manifest, verifies the record, reruns the decisions and compares regenerated editions to the files. The checker uses the same editorial code. An independently implemented algorithm checks the packing optimum. Other methods use deterministic replay, which can repeat a systematic error.

For **someone else's export**, inspect the data using a trusted OpenExplora checkout with `npm run verify -- /path/to/record.json`. Do not run their checker. The data-only command checks the submitted record and any included projections. It does not check neighboring HTML, CSV or media files. If a projection has changed across versions, use the matching trusted software version. A checksum is not a digital signature.
