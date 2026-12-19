// Own a fresh study directory. Never write data, test weights or row-level
// relevance judgements to the checkout or to the user's application profile.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sources from './sources.json' with { type: 'json' }
import assert from 'node:assert/strict'
const arg = process.argv[2]
if (!arg)
  throw Error('Pass a folder of original archives or --download to fetch the pinned public inputs.')
const out = mkdtempSync(join(tmpdir(), 'openexplora-adaptation-'))
console.log('Fresh evaluation directory', out)
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' })
function stage(name, url, sha) {
  const dest = join(out, name)
  if (arg === '--download')
    run(
      'curl',
      '--fail',
      '--location',
      '--proto',
      '=https',
      '--max-time',
      '360',
      '--retry',
      '2',
      '--output',
      dest,
      url,
    )
  else copyFileSync(join(resolve(arg), name), dest)
  assert.equal(digest(dest), sha, 'Changed ' + name)
}
for (const [k, [path, sha]] of Object.entries(sources))
  stage(
    k + '.zip',
    path === 'beir'
      ? 'https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/' + k + '.zip'
      : 'https://archive.ics.uci.edu/static/public/' + path + '.zip',
    sha,
  )
stage(
  '849.zip',
  'https://archive.ics.uci.edu/static/public/849/power+consumption+of+tetouan+city.zip',
  '3c4bf684161180937043a9fb65701a83d44b740b0d42f0492b6e7aec57ddbbfe',
)
stage(
  'power.csv',
  'https://data.open-power-system-data.org/time_series/2020-10-06/time_series_60min_singleindex.csv',
  '6a7f2bc571314cbf9c321cc03437691cd4be95c3a6f075e60ff99e8035c704c8',
)
const node = (script, ...args) =>
  run(process.execPath, 'evals/adaptation/' + script + '.mjs', out, ...args)
for (const script of ['series', 'power'])
  run(process.env.PYTHON || 'python3', '-B', 'evals/adaptation/' + script + '.py', out)
node('forecast')
node('power', '--train')
node('power')
node('power', '--replicate')
node('power', '--train', '--refined')
node('power', '--replicate', '--refined')
node('prepare', ...Object.keys(sources).filter((k) => sources[k][0] === 'beir'))
node('train')
node('audit')
const fingerprints = {}
for (const name of [
  'controllers',
  'search',
  'forecast',
  'successors',
  'power-results',
  'replication-results',
  'refined',
  'refined-results',
]) {
  fingerprints[name] = digest(join(out, name + '.json'))
}
writeFileSync(join(out, 'fingerprints.json'), JSON.stringify(fingerprints, null, 2) + '\n')
console.log('Finished. Compare fingerprints.json in', out, 'with docs/adaptation/fingerprints.json')
