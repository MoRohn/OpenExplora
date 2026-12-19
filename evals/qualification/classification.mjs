import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { routePlan } from '../../web/guide.js'
import { documents } from '../../web/outputs.js'
import assert from 'node:assert/strict'
export function input(uat, name) {
  const question =
    name === 'iris'
      ? 'Can I restrict a one-nearest-neighbor classifier to the first two measurements without losing more than one correct prediction? Compare plain Euclidean distances and return the predicted class for every test sample.'
      : 'Should a local classifier for wine use just the first two features? Compare against all features at identical single nearest neighbor Euclidean search budgets. Save the predicted classes so I can check them.'
  const sources = ['Train', 'Test'].map((k) => ({
    label: k,
    kind: 'Text',
    locator: 'Document',
    text: readFileSync(join(uat, 'review/inputs', name + k + '.csv'), 'utf8'),
  }))
  return { question, sources, plan: routePlan(question, sources) }
}
export function check(uat, name, pkg, out) {
  const a = pkg.record.steps.at(-1).artifact,
    files = documents(pkg)
  assert.ok(files['predictions.csv'])
  const key = JSON.parse(readFileSync(join(uat, 'review/sealed', name + '.json')))
  const hits = {}
  for (const [k, method] of [
    [2, 'first'],
    [a.features.length, 'all'],
  ]) {
    const labels = a.predictions.map((x) => x[method].label)
    assert.deepEqual(labels, key.predictions[k])
    hits[method] = labels.filter((l, i) => l === key.truth[i]).length
  }
  writeFileSync(join(out, name + '.csv'), files['predictions.csv'])
  return { n: a.count, changed: a.changed, hits }
}
