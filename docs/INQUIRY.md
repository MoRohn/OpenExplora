# Learning which observation to make next

An astronomer has time to inspect eight signals. An engineer wants lower runtime under several resource limits. A reader wants the passages needed to check a paper’s claim. OpenExplora now tests the order of those inspections with the same budget for each strategy.

## Try it in Studio

Ask “Which designs give us the shortest time for less material?” and attach this illustrative CSV.

```csv
Design,Cost kg,Speed,Minimize time
A,1,0,7
B,2,1,6
C,3,2,5
D,4,3,8
E,5,4,4
F,6,5,3
G,7,6,3
H,8,7,?
```

The question and headings select the route. A question mark means the answer is unknown. **Outputs → Review sheet** gives you a CSV to finish. Set H to 5 and resubmit the table. The full review finds A, B, C, E and F on the trade-off frontier. G takes more material than F for the same time. The trial has three checks and can miss strong options. **Inspection order** records the paths, outcomes and scores for every approach.

| Goal | Header or input | Review |
| --- | --- | --- |
| Search for confirmed signals | `Sample,Flux,Width,Confirmed` | 1 for confirmed, 0 for negative |
| Find useful designs | `Design,Cost grams,Speed,Maximize strength` | Nonnegative cost, numeric observations, one outcome to minimize or maximize |
| Check supporting evidence | `Passage,Document,Text,Required` | 1 for required, 0 otherwise |
| Start a reading plan | Ask “Which passages support this claim?” with one passage per line | Begin with a proposed passage and mark the review sheet |

Use 8–96 rows, unique identifiers, one entry per line and no repeated inputs. Quote commas inside fields. Keep each source within the 30,000-character preview. Keep labels, answer keys and post-test features out of the descriptors. An experiment can check agreement with supplied reviews. It cannot certify the truth of those reviews.

## What learns

The [frozen candidate](../engine/inquiry-v1.json) picks one of eight adaptive strategies before revealing new labels. The portable checker replays every step. The first training stream supplies all three sets of weights. The trial always shows the default comparison. Glimmer stays frozen and the four existing specialists are unchanged.

For each complete review, allow a quarter of the rows rounded up, between three and ten. Reward is the average fraction recovered after each inspection. Signal and reading tasks count the labeled positives. Design search averages improvement over the worst performance at each distinct cost ceiling and divides by the attainable improvement using all designs. A flat outcome or no positives earns zero. Terminal recovery is reported separately.

The [first experiment](../evals/inquiry/protocol.json) uses a full-information contextual bandit. On closed cases all eight returns can be recomputed. The reward gradient is exact for that distribution. Agreement of successive training gradients changes the next learning rate. The first experiment keeps those rate updates when a proposed policy fails. The [follow-up](../evals/inquiry/continue.json) learns separate choices for the opening and two feedback states, using incremental recovery on the parent trajectory. It rejects the entire update on a failed gate. Neither approach modifies the verifier or its targets.

When private learning is enabled, four complete, disjoint local sets of one kind trigger an idle trial. Three fit the policy and the last tests it. Retention checks use up to 24 preceding probes. Strict improvement and no loss of terminal yield or earlier average scores are required. A retained update can suggest the next private inspection. It cannot change the portable trial. Repeated rows, imports, derived reports and marked fixtures are excluded. Withdrawal clears the dependent family. In the [signed app exercise](inquiry/native.json), 36 Explorations generated nine trials with nine restarts. One update was retained. All three offline packages reproduced and all three policy families cleared on exclusion.

## What improved

The [transfer audit](inquiry/audit.json) tested 1,012 cases after training on 1,651 development cases split across two independent streams with three windows each. Separate test questions from two collections and seven additional numeric datasets formed the audit. Both streams improved annotated passage recovery over keyword order on the two reading tasks. One design stream kept the default. Remote sensing and rare-signal results were mixed. The strongest fixed rule often tied or beat the learner.

The [follow-up](inquiry/followup.json) used 991 additional same-source cases. The table gives average recovery, in percent, on the same examples for both training streams.

| Task | Cases | Default | Switching trial A | Switching trial B |
| --- | ---: | ---: | ---: | ---: |
| Pulsar search | 180 | 51.32 | 71.57 | 70.44 |
| GPU configuration | 180 | 95.12 | 95.34 | 95.33 |
| Scientific paper review | 181 | 44.21 | 45.80 | 45.73 |
| Multi-document questions | 450 | 64.43 | 71.13 | 71.41 |

Only pulsar search and multi-document reading cleared a positive lower 95% paired bootstrap bound against the default in both streams. **No task cleared the full comparison against all controls in both streams.** There is no consistent advantage attributable specifically to learning the step sizes. The two streams share evaluation cases. Documents, adjacent observations and related configurations may be correlated. Replaying historical data cannot establish new discoveries, causal effects or gains on physical experiments.

## Data and reproduction

The [input manifest](../evals/inquiry/inputs.json) records exact URLs and SHA-256 values. The [preparation script](../evals/inquiry/prepare.py) defines the transformations and labels. The 13 [UCI](https://archive.ics.uci.edu/) datasets cover HTRU2, Landsat, rice, wilt, ionosphere, glass, pen digits, SGEMM, concrete, airfoils, yachts, computer hardware and auto MPG. Each numeric episode is a shuffled block of 32 distinct input vectors. Costs such as inverse Froude number are comparison choices. The [QASPER](https://allenai.org/data/qasper) subset uses one eligible question with matched evidence per paper. The [HotpotQA](https://huggingface.co/datasets/hotpotqa/hotpot_qa) subset uses multi-document questions filtered by topic. These are curated replay tasks. Check the upstream terms before reuse. Source rows, paper texts and private derivatives stay outside this checkout.

Run from a trusted copy with Node 24.24.0 and Python with venv support. The script downloads missing inputs to the external folder, checks every pin, retrains both experiments, verifies frozen checkpoints and compares both aggregate reports byte for byte.

```sh
out="$(mktemp -d)"
python3 -m venv "$out/env"
"$out/env/bin/python" -m pip install -r evals/inquiry/requirements.txt
PYTHON="$out/env/bin/python" bash evals/inquiry/reproduce.sh "$out"
node --test tests/inquiry.test.mjs
# Optional isolated Mac test with OE_MUSE_HOME set to the local Muse installation
node evals/inquiry/native.mjs /path/to/OpenExplora.app "$out/cases"
```
