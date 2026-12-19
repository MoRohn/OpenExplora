// Run from the repository root with Node 24.14+. No server or archive.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verify } from '../engine/record.mjs'

const read = (name) => readFileSync('examples/pantry/' + name, 'utf8')
const csv = read('pickups.csv')
const rows = csv
  .trim()
  .split('\n')
  .slice(1)
  .map((line) => {
    const [key, size, minutes, cutoff] = line.split(',')
    return { key, size, minutes: Number(minutes), cutoff: Number(cutoff) }
  })
assert.equal(rows.length, 7)
const original = JSON.parse(read('original.json'))
const fork = JSON.parse(read('cedar.json'))
assert.equal(fork.record.parent, original.record.id)
assert.equal(fork.record.question, original.record.question)

// Decode a rank by choosing from the remaining rows in successively smaller bases.
// This enumerates all 7! orders without using the planner or its subset checker.
function order(rank) {
  const pool = rows.slice()
  const sequence = []
  while (pool.length) {
    const index = rank % pool.length
    rank = Math.floor(rank / pool.length)
    sequence.push(pool.splice(index, 1)[0])
  }
  return sequence
}
const orders = Array.from({ length: 5040 }, (_, i) => order(i))
const key = (sequence) => sequence.map((r) => r.key).join(' ')
assert.equal(new Set(orders.map(key)).size, 5040)

function score(sequence, cost, extension) {
  let elapsed = 0,
    changes = 0
  const timeline = sequence.map(({ key, size, minutes, cutoff }, i) => {
    if (i && sequence[i - 1].size !== size) changes++
    elapsed += minutes
    const finish = elapsed + cost * changes
    const due = cutoff + Number(key === extension)
    return { key, finish, due, late: finish > due }
  })
  return { timeline, elapsed: timeline.at(-1).finish, late: timeline.filter((t) => t.late).length }
}

const grouped = orders.filter((sequence) => {
  const sizes = sequence.map((r) => r.size)
  return sizes.every((s, i) => sizes.indexOf(s) === i || sizes[i - 1] === s)
})
const better = (a, b) => ((a.late - b.late || a.elapsed - b.elapsed) <= 0 ? a : b)
for (const [pkg, extension] of [
  [original, null],
  [fork, 'Cedar'],
]) {
  assert.equal(verify(pkg).verified, 3)
  const { record } = pkg
  assert.equal(record.model, null)
  assert.deepEqual(
    record.sources.map((s) => s.text),
    [extension ? csv.replace('Cedar,Large,9,39', 'Cedar,Large,9,40') : csv, read('shift.txt')],
  )
  const { results } = record.steps.at(-1).artifact.result
  assert.deepEqual(
    results.map((r) => r.cost),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  )
  console.log(extension ? '\nCedar cutoff 40' : 'Original cutoffs')
  console.log('Each score shows missed pickups / finish minute.')
  const summary = []
  for (const { cost, options } of results) {
    const scores = orders.map((s) => score(s, cost, extension))
    const winners = [
      scores[0],
      grouped.map((s) => score(s, cost, extension)).reduce(better),
      scores.reduce(better),
    ]
    assert.equal(options.length, 3)
    options.forEach((result, i) => {
      // Ties may have different witnesses. Check the score and the actual timeline.
      const { late, elapsed } = winners[i]
      assert.deepEqual([result.late, result.elapsed], [late, elapsed])
      const sequence = result.timeline.map((t) => rows.find((r) => r.key === t.key))
      assert.equal(new Set(sequence).size, rows.length)
      if (i === 0) assert.deepEqual(sequence, rows)
      if (i === 1) assert.ok(grouped.some((s) => key(s) === key(sequence)))
      assert.deepEqual(score(sequence, cost, extension), result)
    })
    const feasible = scores.filter((s) => !s.late).length
    const [listed, groupedScore, best] = winners.map((s) => s.late + '/' + s.elapsed)
    summary.push({ switch: cost, listed, grouped: groupedScore, best, 'all on time': feasible })
    if (cost === 4) assert.equal(feasible, 1)
    if (cost === 5) assert.equal(feasible, extension ? 1 : 0)
    if (cost > 5) assert.equal(feasible, 0)
  }
  console.table(summary)
}

console.log('\nFive-minute switches, one cutoff extended by one minute')
const counts = {}
for (const { key: pantry } of rows) {
  const fits = orders.filter((sequence) => !score(sequence, 5, pantry).late)
  counts[pantry] = fits.length
  console.log(
    pantry.padEnd(6),
    fits.length,
    ...fits.map((sequence) => sequence.map((r) => r.key).join(' → ')),
  )
}
assert.deepEqual(counts, { Ash: 0, Bay: 0, Cedar: 1, Dale: 0, Elm: 0, Fern: 0, Grove: 0 })
