# First-use accessibility checks

The public experience requires explicit publication consent. The private Studio keeps the run in its own Library. Test both with disposable profiles and the same reviewed example.

## Repeat the checks

Use Node 24 with the locked development dependencies, Google Chrome and the Playwright builds of Firefox and WebKit. Run from the repository root.

```sh
reports="$(mktemp -d)"
node evals/qualification/accessibility.mjs "$reports"
node evals/qualification/privacy.mjs "$reports/transfer.json"
npm run audit:public
```

The [browser suite](../evals/qualification/accessibility.mjs) starts loopback servers and cleans up its temporary data. Each JSON report lists the browser version, width, actual application revision, page titles, focused controls, observed progress, issues, post paths and recovery outcome. Exit status is nonzero on a failed assertion. Append case names to select a subset.

| Cases | Coverage |
| --- | --- |
| `quick`, `deep` | Public Chrome at 320 and 390 CSS pixels with touch input. Quick also exercises forced colors. |
| `demo` | Seoul bicycle study, 768 pixels. Inspect the changing comparison before submission. |
| `desktop` | Chrome, 1280 pixels. Inject one 503 into the browser, keep the reviewed copy and retry. Hold the second poll during inspection of the actual progress screen. |
| `firefox`, `webkit` | Short 720 × 420 desktop viewport and 375-pixel touch viewport. |
| `local`, `local-small` | Private Studio from source with empty data directories, no bundled model installation, desktop Chrome and narrow WebKit. |

The tests check the named action and result rather than just the presence of a button. They require visible and associated validation feedback, an unchanged reviewed request, one accepted record, a replayable answer, keyboard access to evidence, an offline report and recovery after process restart. In the heat shield Deep dive, recompute every two-pair omission from the input and compare the count, original mean and extremes with the three displayed rows. A quick run must omit that analysis.

The automated scans cover selected WCAG A and AA rules. Inspect the issue lists and failed assertions. The controlled poll and denial checks exercise recovery, so their timings do not measure service capacity.

## Native and keyboard checks

1. Use a disposable public service. Record the application revision and prior zoom. Open an isolated browser session for each mode. Use only the supplied examples.
2. At 200% page zoom, reach the question, choose the materials example and inspect the plan. On Safari with default keyboard navigation, use Option–Tab to include links and buttons. Confirm that the page title changes and the focused control is visible.
3. Open the exact copy. Cancel and confirm return to the review button. Submit with consent unchecked. Check the error and focus on the checkbox. Correct it and continue on the replica.
4. Check the finding heading, qualification and supporting calculation. Enter a long evidence block, scroll by keyboard and press Escape. Focus should return to the original link. Verify the record, step through replay and reopen after reload.
5. Inspect the outputs and offline document. Confirm that the report’s evidence links work without the service. Restore the previous zoom and close the test session.

Record native Safari separately from WebKit. A browser accessibility tree can establish names, roles and focus. Check actual speech separately if enabled by the operator. A touch viewport cannot establish behavior on a physical phone. Print-to-PDF checks do not establish paper print quality.
