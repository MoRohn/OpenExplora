# Contributing

Choose a small, checkable change. A good first contribution is a failing fixture, a clearer explanation of a null result, or a new source adapter with a test for partial extraction.

1. Fork the repository, create a branch and use Node 24.14 or later. Run `npm ci --ignore-scripts` for development tools.
2. Run `npm run verify` and `npm test` before editing. Run `npm run kernel && npm test` for native work.
3. Add a minimal fixture you can lawfully publish. Use synthetic data and document how you constructed it. Keep answers out of the proposed experiment.
4. For changed calculations, version the evaluator and preserve old record semantics. Include a case where the proposed improvement fails. Regenerate `docs/inventory.json` with `node tools/inventory.mjs`.
5. For presentation changes, compare narrow and wide screens, keyboard access, reduced motion, an offline report and a missing source. Include the behavior that would make your conclusion wrong.
6. Open a pull request describing scope, verification and limitations. Include upstream notices for new dependencies.

Submitting a contribution means you have permission to provide it under the applicable [project terms](NOTICE). Do not attach personal records, model files, passwords, browser profiles or private source material.

## Reporting concerns

Use the repository’s private vulnerability reporting feature if available, or arrange a private channel with the maintainer before sharing sensitive details. For a public demo correction, contact that instance’s operator with the run ID and a short description. A public issue should never repeat restricted evidence.
