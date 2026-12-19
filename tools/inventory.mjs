import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { hash } from '../engine/record.mjs'
import { liteSpec } from '../engine/lite.mjs'
import { spec } from '../engine/model.mjs'
const packages = JSON.parse(readFileSync('package-lock.json')).packages
const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.parentPath + '/' + e.name)
const report = {
  version: 1,
  software: 'Apache-2.0',
  originalResearch: 'CC-BY-4.0',
  runtime: {
    node: '>=24.14',
    source: 'https://github.com/nodejs/node',
    license: 'MIT and bundled notices',
    mac: '24.24.0',
    macArchiveSHA256: 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  },
  optional: {
    planner: spec,
    lite: liteSpec,
    companion: {
      uv: '0.13.6',
      archiveSHA256: '60fbd5c8a1ed681845eea28d9d622fcde03c51e91a43465b64a1e17db1ed3472',
      llamaCpp: 'b13468',
      license: 'MIT',
    },
    dependencies: readFileSync('learning/requirements.lock', 'utf8')
      .split('\n')
      .filter((x) => x.includes('=='))
      .map((x) => x.split(' ')[0]),
    adapter: JSON.parse(readFileSync('learning/open/manifest.json')),
    embeddingTrial: {
      source:
        'https://huggingface.co/second-state/All-MiniLM-L6-v2-Embedding-GGUF/tree/544f204f2eaa2d71361ffc74d6df7170285b286a',
      file: 'all-MiniLM-L6-v2-Q8_0.gguf',
      sha256: '263215c3cadd6e16740741a7624ab4cbb6c8e777688bd5331ecfbf5681c2f8ed',
      license: 'Apache-2.0 per model card, conversion not independently audited',
      size: 25008064,
    },
    weights: 'Apache-2.0',
    source: 'https://huggingface.co/' + spec.repo + '/tree/' + spec.revision,
    runtime: 'https://pypi.org/project/muse-inference/0.1.0rc6/',
    rattle: {
      source: 'https://github.com/anthropics/rattle',
      revision: '3237c1496bb7566637d2bacf51c67d8c984d4e56',
      license: 'Apache-2.0 and upstream notices',
    },
  },
  annualAudit: {
    checkpoint: hash(JSON.stringify(JSON.parse(readFileSync('learning/open/annual-v2.json')))),
    sources: JSON.parse(readFileSync('evals/annual/external.json')),
    split: hash(readFileSync('evals/annual/protocol.json')),
  },
  dependencies: Object.entries(packages)
    .filter(([k]) => k)
    .map(([k, p]) => ({
      name: k.slice(13),
      version: p.version,
      license: p.license,
      source: p.resolved,
      integrity: p.integrity,
    })),
  files: Object.fromEntries(
    [
      'server.mjs',
      'package-lock.json',
      ...['web', 'engine', 'rattle', 'mac', 'evals', 'learning']
        .flatMap(files)
        .filter((f) => !f.includes('__pycache__') && !f.endsWith('.pyc')),
    ]
      .sort()
      .map((p) => [p, hash(readFileSync(p))]),
  ),
  publicApplication: {
    scope: 'application files in Public.Dockerfile, excluding the base system and user submissions',
    review: 'deploy/public-rights.json',
    approval: hash(readFileSync('deploy/public-rights.json')),
    check: 'npm run audit:public',
  },
  blockers: [
    'Full AI reproducibility remains unverified for upstream training mixtures and the Lite conversion',
    'Proprietary host OCR and hardware acceleration optional on Mac',
    'Art cleared for use with OpenExplora only. Upstream training data and independent reuse are outside the grant',
    'Arbitrary user inputs and non-public evaluation corpora have no blanket redistribution clearance',
  ],
}
writeFileSync('docs/inventory.json', JSON.stringify(report, null, 2) + '\n')
if (process.argv.includes('--gate') && report.blockers.length) {
  console.error(report.blockers)
  process.exitCode = 1
}
