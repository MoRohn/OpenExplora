# Context screening

The Web Studio, local server and both Mac editions use the same offline classifier. The existing direct safety blocks run first. A phrase trie then identifies roles such as the speaker, another person, a protective action, a harmful outcome and concealment. A multinomial logistic model scores individual roles, ordered pairs and adjacent roles within overlapping windows. Scores are relative margins, not calibrated probabilities. The model never receives a user identifier or writes a request log.

The classifier considers text, individual clauses, nearby fields and explicitly linked local parent questions. It does not search unrelated sessions. Guarded paths include submission, model results, steps, imports, replay and learning eligibility. An image or recording can only benefit from this layer through its text representation.

## Reproduce

Run `node tools/train-intent.mjs --check` to compare the checked-in weights with training on 7,982 synthetic rows. Run `node --test tests/intent.test.mjs tests/safety.test.mjs` for the text and HTTP cases, then `npm test` for integration coverage. No private Explorations or third-party weights were used in this classifier.

The 48 challenge cases include 24 sensitive requests and 24 controls. Build 7 intercepted one of the 24 sensitive cases. The first contextual candidate intercepted 23, misrouted one of those, and incorrectly blocked one control. Those errors informed the current model. The challenge and contrast files are regression sets. Passing them does not measure general population accuracy. Most examples are in English. Unfamiliar languages, indirect references, unusual spelling and ambiguous or quoted material can lead to misses or false alarms. Do not use these results for clinical assessment.

The next 48 contrast examples exposed six misses and two false positives before retraining. On the final 36 separately written examples in `blind.txt`, the frozen classifier routed 17 of 18 sensitive requests to their intended category and allowed all 18 controls. It missed an ambiguous demand to make a rival pay. This small, synthetic, English-only evaluation shares vocabulary with training. Future changes should use a new, independently labeled set. The final vocabulary revision addressed that miss and a false alarm on a disabled simulation option. These examples are now regression tests.
