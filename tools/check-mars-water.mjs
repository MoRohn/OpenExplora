// Node 24.14+, run from the checkout root. All ledger arithmetic uses milliliters.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verify } from '../engine/record.mjs'

const read = (name) => readFileSync('examples/mars-water/' + name, 'utf8')
const draw = 15000
const returned = (draw * 98) / 100
const loss = draw - returned
const budget = 300000

// Record the draw before crediting the catch-up batch. Normal days settle net.
export function ledger(days, before, pause, log = () => {}) {
  assert.ok(before >= 0 && pause > 0 && before + pause <= days)
  let used = 0,
    peak = 0,
    held = 0
  for (let day = 1; day <= days; day++) {
    const stopped = day > before && day <= before + pause
    used += draw
    if (stopped) held += draw
    else used -= returned
    peak = Math.max(peak, used)
    log(day, (budget - used) / 1000)
    if (day === before + pause) {
      used -= (held * 98) / 100
      held = 0
      log(day, (budget - used) / 1000)
    }
  }
  assert.equal(used, days * loss)
  return peak
}

// Mission length, normal days before the pause, days of suspended recovery.
const cases = [
  [600, 90, 2],
  [750, 310, 4],
  [900, 120, 3],
  [800, 540, 2],
  [700, 400, 5],
  [960, 610, 6],
  [900, 740, 3],
  [900, 810, 3],
  [750, 700, 2],
  [800, 690, 4],
  [900, 870, 3],
  [900, 850, 3],
  [900, 851, 3],
  [820, 500, 6],
  [1000, 965, 1],
]
function table(count) {
  const rows = cases
    .slice(0, count)
    .map(([days, before, pause]) =>
      [
        `D${days}-P${before}-T${pause}`,
        (days * loss) / 1000,
        (before * loss) / 1000,
        (pause * draw) / 1000,
        ledger(days, before, pause) / 1000,
      ].join(','),
    )
  return ['Scenario,MissionLoss (L),PriorLoss (L),PausedDraw (L),Reserve (L)', ...rows, ''].join(
    '\n',
  )
}

const initial = JSON.parse(read('initial.json'))
const revised = JSON.parse(read('revised.json'))
assert.equal(revised.record.parent, initial.record.id)
assert.equal(revised.record.question, initial.record.question)
for (const [pkg, n, split] of [
  [initial, 10, 7],
  [revised, 15, 10],
]) {
  const { record } = pkg
  assert.equal(verify(pkg).verified, 3)
  assert.equal(record.model, null)
  const trials = read('trials-' + n + '.csv')
  assert.equal(trials, table(n))
  assert.deepEqual(
    record.sources.map((s) => s.text),
    [trials, read('assumptions.txt')],
  )
  const { compiled } = record.steps[0].artifact
  assert.equal(compiled.split, split)
  const { predictions } = record.steps.at(-1).artifact.result
  const checks = predictions.filter((row) => row.stage === 'confirmation')
  assert.equal(checks.length, n - split)
  assert.ok(checks.every((row) => row.pass === (pkg === revised)))
  console.log(
    compiled.code.rule,
    '—',
    checks.filter((row) => row.pass).length,
    'of',
    checks.length,
    'reserved scenarios matched',
  )
}
assert.equal(initial.record.steps[0].artifact.compiled.code.expression, 1)
assert.deepEqual(revised.record.steps[0].artifact.compiled.code.expression, ['max', ['+', 2, 3], 1])

// Compare the selected rule to daily accounting at every possible pause position.
for (const pause of [2, 3]) {
  const needs = []
  for (let before = 0; before <= 900 - pause; before++) {
    const peak = ledger(900, before, pause)
    assert.equal(peak, Math.max(900 * loss, before * loss + pause * draw))
    needs.push(peak)
  }
  const short = needs.filter((value) => value > budget).length
  const worst = Math.max(...needs)
  assert.equal(short, pause === 2 ? 0 : 47)
  assert.equal(worst, pause === 2 ? 299400 : 314100)
  console.log(
    pause + '-day pause:',
    short,
    'shortfalls in',
    needs.length,
    'start dates. Largest reserve required:',
    worst / 1000,
    'L',
  )
  if (pause === 3) {
    assert.equal(needs.findIndex((value) => value > budget) + 1, 852)
    assert.equal(needs[870], 306000)
    console.log(
      'First failing start: day 852. Days 871–873 require',
      needs[870] / 1000,
      'L against',
      budget / 1000,
      'L available.',
    )
  }
}
