import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hash } from '../engine/record.mjs'
import { liteSpec } from '../engine/lite.mjs'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const path = process.argv[2]
const read = (p) => readFileSync(p, 'utf8')
const files = JSON.parse(read('deploy/public-rights.json')).files
const version = JSON.parse(read('package.json')).version
const glimmer = JSON.parse(read('learning/bases.json'))
const commit = git('rev-parse', 'HEAD')
const manifest = {
  format: 'openexplora-site/1',
  version,
  commit,
  tree: git('rev-parse', 'HEAD^{tree}'),
  image: read(join(path, 'IMAGE.txt')).trim(),
  tag: 'openexplora:site-' + commit,
  revision: read(join(path, 'REVISION')).trim(),
  kind: 'coupled',
  schema: 3,
  reads: [1, 2, 3],
  config: 1,
  records: [1, 2, 3, 4, 5],
  mac: JSON.parse(read('deploy/mac-release.json')),
  previousMac: JSON.parse(read('deploy/previous-mac.json')),
  models: { public: null, standard: glimmer.sha256, lite: liteSpec.sha256 },
  policy: { arrivalPerMinute: 12, pending: 4, perSession: 1, retention: 'inactive-90d', review: 'review-spans/1' },
  node: process.version,
  docker: execFileSync('docker', ['version', '--format', '{{.Server.Version}}'], {
    encoding: 'utf8',
  }).trim(),
  runtime: read('deploy/Public.Dockerfile').split('\n')[0],
  dependencies: hash(read('package-lock.json')),
  assets: Object.fromEntries(
    Object.entries(files)
      .filter(([name]) => name.startsWith('web/'))
      .map(([name, x]) => [name, x.digest]),
  ),
  checksums: hash(read('deploy/public-rights.json')),
  provenance: process.env.GITHUB_RUN_ID || 'local rehearsal',
}
if (!/^[a-f0-9]{64}$/.test(manifest.revision) || !manifest.image.endsWith(' linux/amd64'))
  throw Error('Unexpected image identity')
writeFileSync(join(path, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
