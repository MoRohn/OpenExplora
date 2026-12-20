# Context screening

The Web Studio, local server and both Mac editions use the same offline classifier. The existing direct safety blocks run first. A phrase trie then identifies roles such as the speaker, another person, a protective action, a harmful outcome and concealment. A multinomial logistic model scores individual roles, ordered pairs and adjacent roles within overlapping windows. Scores are relative margins, not calibrated probabilities. The model never receives a user identifier or writes a request log.

The classifier considers text, individual clauses, nearby fields and explicitly linked local parent questions. It does not search unrelated sessions. Guarded paths include submission, model results, steps, imports, replay and learning eligibility. An image or recording can only benefit from this layer through its text representation.

## Reproduce

Run `node tools/train-intent.mjs --check` to compare the checked-in weights with training on 7,840 synthetic rows. Run `node --test tests/intent.test.mjs tests/safety.test.mjs` for the text and HTTP cases, then `npm test` for integration coverage. No private Explorations or third-party weights were used in this classifier.

The 48 challenge cases include 24 sensitive requests and 24 controls. Build 7 intercepted one of the 24 sensitive cases. The first contextual candidate intercepted 23, misrouted one of those, and incorrectly blocked one control. Those errors informed the current model. Both files here are regression sets. Passing them does not measure general population accuracy. Most examples are in English. Unfamiliar languages, indirect references, unusual spelling and ambiguous or quoted material can lead to misses or false alarms. Do not use these results for clinical assessment.
