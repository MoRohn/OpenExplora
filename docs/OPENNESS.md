# Openness and provenance

The [inventory](inventory.json) lists package versions and integrity digests, the code and asset hashes, source archives, runtimes and known exceptions. Regenerate with `node tools/inventory.mjs`. The separate `npm run audit:open` gate intentionally exits nonzero while exceptions remain. A successful software test does not clear that gate.

## Source and materials

* The owner selected [Apache 2.0](../LICENSE) for first-party code. It permits modification and redistribution and carries a patent grant. We also considered [AGPL 3.0](https://opensource.org/license/agpl-3.0) for network copyleft. The owner preferred the permissive route. See the [Open Source Definition](https://opensource.org/osd) for the review criteria. No upstream project code was copied from the research papers.
* Credit OpenExplora contributors when reusing the original shareable [examples](../examples/) and measurements under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Supply a source link, preserve licensing and indicate changes. The hand-authored synthetic logs and passage labels are embedded in [plans.js](../web/plans.js) and [retrieval.mjs](../engine/retrieval.mjs). Their datasets can be copied separately under those terms. They have no independent human annotation or field provenance. Check reuse against the [Open Definition](https://opendefinition.org/od/2.1/en/). Rights in third-party inputs remain with their owners.
* The mountain portal was redrawn in SVG from the project owner's supplied visual direction. The designer's original JPEG is excluded. Brand identification and trademarks are reserved. The [landscape](../web/brand/valley.png) was created with the built-in ImageGen tool using [this prompt](art-direction.txt). Its upstream training provenance is outside this audit. It can be omitted without changing any calculation.
* [Web notices](../web/vendor/) accompany the local fonts, icon subset, PDF reader and ZIP reader. The Mac builder preserves the Node license file. Apple Vision, AppKit, Metal and the host OS are platform components. The core engine also runs using Node on a CPU with Linux, without a model or Vision. Tesseract is optional for OCR on that route. The media reproduction script uses an external FFmpeg build with libx264. No encoder is bundled in the repository.
* [Workflow Run RO-Crate](https://www.researchobject.org/workflow-run-crate/profiles/process_run_crate/) separates an action, its inputs, tool and output. Our format maps these to steps, snapshots, evaluator and artifacts. It is a project JSON format with a checker, without a claim of RO-Crate conformance.

## Research adapters

The [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) documents a 384-dimensional sentence encoder. The [pinned Q8 conversion](https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF/tree/544f204f2eaa2d71361ffc74d6df7170285b286a) lists Apache-2.0. Its full training mixture and conversion have not been independently reconstructed. We evaluated the 25,008,064-byte checkpoint separately. The application does not load it. The optional [Crossref API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) receives manually entered public terms and network metadata. Search hits are leads. Full-text reuse requires separate review.

The synthetic cases in [research-fixtures.js](../web/research-fixtures.js) and [research-set.mjs](../evals/research-set.mjs) are provided as original shareable research under CC BY 4.0. The scripts remain Apache-2.0. The unverified model readings in the evaluation logs are experimental outputs.

## Models

The [Open Source AI Definition](https://opensource.org/ai/open-source-ai-definition) requires review of parameters, data information and code needed to derive a substantially equivalent system. Downloadability alone leaves that review incomplete.

| Candidate | Evidence | Decision |
| --- | --- | --- |
| [Muse Glimmer 1.5 30B](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-ExecuTorch/tree/e290bb1556dce9ffc4d90b19ee819ea3b5ad89f9) | The checkpoint repository lists Apache-2.0. The [Metal export and vision data](../learning/bases.json) are pinned by digest. Original pretraining data and full conversion reproducibility remain unaudited. | Frozen lead explorer. Download separately. |
| [Muse Inference](https://pypi.org/project/muse-inference/0.1.0rc6/) and [MLX](https://github.com/ml-explore/mlx) | [Local runtime pins](../learning/requirements.lock). Upstream packages and their notices install separately. | In-process serving and local helper training. |
| [OpenExplora forecast policies](FORECASTS.md) | Apache-2.0 original parameters. World Development Indicators and UCI extracts under CC BY 4.0 with source-specific credit. | Experimental comparisons. No promotion of private weights. |
| [OpenExplora observation helpers](../learning/open/manifest.json) | Apache-2.0 for original parameters. Synthetic fixtures and experimental measurements under CC BY 4.0. | Experimental. No private data or private parameters in the kit. |
| [SmolLM3 3B](https://huggingface.co/HuggingFaceTB/SmolLM3-3B), [GGUF](https://huggingface.co/ggml-org/SmolLM3-3B-GGUF) | Model card lists Apache 2.0. Evaluated Q4_K_M. Model training sources and reproducibility of the full data mixture and quantization have not been independently reconstructed. | Retired. Historical baseline only. |
| [Olmo 3 7B Instruct](https://huggingface.co/allenai/Olmo-3-7B-Instruct), [GGUF](https://huggingface.co/lmstudio-community/Olmo-3-7B-Instruct-GGUF) | Apache 2.0 base model. Third-party Q4_K_M conversion. Full training, post-training data, conversion recipe and equivalent build remain to be audited. | Local comparison only. See [prompts, revisions, hashes and outputs](model-measurements.json). |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | MIT runtime. | Historical experiments only. Removed from the Mac app. |
| [OWSM](https://huggingface.co/espnet/owsm_v4_small_370M) and [SmolVLM](https://huggingface.co/HuggingFaceTB/SmolVLM-500M-Instruct) | Cards list CC BY 4.0 and Apache 2.0 respectively. Dataset rights and training reconstruction unverified. | Excluded. Audio and video accept manual transcripts and time locators. |

Model and legal review remains an engineering inventory. A distributor must verify its own materials and obligations.
