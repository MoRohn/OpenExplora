// This module runs from the root of an extracted, trusted evidence package.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { verify, hash, pack } from './engine/record.mjs'
import { documents } from './web/outputs.js'
import { renderReport } from './web/exhibit.js'
const read = (file) => readFileSync(file, 'utf8')
const manifest = JSON.parse(read('manifest.json'))
assert.equal(manifest.format, 'openexplora-bundle/1')
for (const [file, expected] of Object.entries(manifest.files)) {
  assert.match(file, /^(?:[a-z]+\/)?[\w-]+(?:\.[\w-]+)?$/i)
  assert.equal(hash(readFileSync(file)), expected, 'Changed file ' + file)
}
const pkg = JSON.parse(read('record.json'))
const result = verify(pkg)
assert.deepEqual(pkg, pack(pkg.record))
assert.equal(pkg.sha256, manifest.record)
const outputs = documents(pkg)
outputs['index.html'] = renderReport(
  pkg.story,
  pkg.record,
  null,
  pkg.challenge,
  read('web/style.css') + '\n' + read('web/story.css'),
  pkg.story.cues.length ? read('web/roof.svg') : '',
)
for (const [file, value] of Object.entries(outputs))
  assert.equal(read(file) === value, true, 'Cannot reproduce ' + file)
console.log('Verified', result, 'and reproduced', Object.keys(outputs).length, 'outputs.')
