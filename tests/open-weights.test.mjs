import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spec } from '../engine/model.mjs'
const read = (file) => readFileSync('learning/' + file)
const sha = (file) => createHash('sha256').update(read(file)).digest('hex')
test('only the frozen Glimmer base and the declared synthetic helper lineage can ship', () => {
  const m = JSON.parse(read('open/manifest.json'))
  assert.equal(m.baseSHA256, spec.sha256)
  assert.equal(m.policy, sha('policy.py'))
  assert.equal(m.recipe, sha('contract.json'))
  for (const file of ['observations.jsonl', 'measurement.json'])
    assert.equal(m[file], sha('open/' + file))
  for (const role of ['plot', 'measurement']) {
    const file = 'open/' + role + '.safetensors'
    assert.equal(m[role].adapter, sha(file))
    const buf = read(file)
    const tensors = JSON.parse(buf.subarray(8, 8 + Number(buf.readBigUInt64LE())))
    assert.equal(tensors.__metadata__, null)
    delete tensors.__metadata__
    assert.deepEqual(Object.keys(tensors).sort(), ['a', 'b', 'mean', 'scale'])
    const width = role === 'plot' ? 165 : 9
    assert.equal(tensors.a.shape[0], width)
    assert.deepEqual(tensors.b.shape, [tensors.a.shape[1], 3])
    assert.deepEqual(tensors.mean.shape, [width])
    assert.deepEqual(tensors.scale.shape, [width])
  }
  const rows = read('open/observations.jsonl')
    .toString()
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
  assert.equal(new Set(rows.map((x) => x.input)).size, rows.length)
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).sort(), ['input', 'tokens', 'vote'])
    assert.match(r.input, /^[a-f0-9]{64}$/)
    assert.match(r.vote, /^[ABC]$/)
    assert.ok(Number.isInteger(r.tokens) && r.tokens > 0)
  }
  const report = JSON.parse(readFileSync('docs/learning/plots.json'))
  assert.equal(m.plot.adapter, report.adapter)
  const transfer = new Set(report.collaboration.map((x) => x.key))
  assert.equal(transfer.size, 30)
  for (const trial of report.trials) {
    let parent = null
    for (const w of trial.windows) {
      assert.equal(w.parent, parent)
      assert.ok(w.selected.every((x) => !transfer.has(x)))
      if (w.acceptedInTrial) parent = w.sha256
    }
    assert.equal(parent, trial.active)
  }
})
test('damaged helper rolls back independently, including a subsequent launch', async (t) => {
  const { trainer } = await import('../engine/training.mjs')
  const { mkdtempSync, cpSync, rmSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { queue } = await import('../engine/queue.mjs')
  const old = process.cwd()
  const dir = mkdtempSync(join(tmpdir(), 'oe-bad-helper-'))
  cpSync('learning', join(dir, 'learning'), { recursive: true })
  const db = queue(dir, 'isolated')
  t.after(() => {
    process.chdir(old)
    db.close()
    rmSync(dir, { force: true, recursive: true })
  })
  process.chdir(dir)
  const runtime = { status: () => ({ installed: true, busy: false }) }
  const app = trainer(db, dir, runtime)
  await app.command('trial')
  await app.command('measure')
  writeFileSync('learning/open/plot.safetensors', 'damaged')
  for (let i = 0; i < 2; i++) {
    const restarted = trainer(db, dir, runtime)
    assert.equal(restarted.status().policy, 'base')
    assert.equal(restarted.status().measurement, 'trial')
    await assert.rejects(restarted.command('trial'), /checksum/)
  }
})
