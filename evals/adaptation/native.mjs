// Exercise the real background scheduler via the signed app. Only public
// observations and a new, disposable local profile are allowed here.
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { routePlan } from '../../web/guide.js'
import { verify, hash } from '../../engine/record.mjs'
const app = resolve(process.argv[2]),
  dir = resolve(process.argv[3])
const data = JSON.parse(readFileSync(join(dir, 'power.json')))
const root = mkdtempSync(join(tmpdir(), 'explora-feedback-'))
const port = 48100 + Math.floor(Math.random() * 750)
const origin = 'http://127.0.0.1:' + port
let proc, exit
async function api(path = 'info', body) {
  const r = await fetch(
    origin + '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { origin, 'X-OpenExplora': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  if (!r.ok) throw Error(await r.text())
  return r.json()
}
async function until(fn) {
  for (let i = 0; i < 160; i++) {
    const x = await fn()
    if (x) return x
    await sleep(150)
  }
  throw Error('Timeout ' + JSON.stringify((await api()).learning))
}
async function launch() {
  assert.ok(process.env.OE_MUSE_HOME)
  if (await api().catch(() => false)) throw Error('Port in use')
  writeFileSync(join(root, '.isolated-study'), '')
  proc = spawn(join(app, 'Contents/MacOS/OpenExplora'), [], {
    env: {
      HOME: process.env.HOME,
      OE_MUSE_HOME: process.env.OE_MUSE_HOME,
      OE_TEST_PROFILE: root,
      OE_TEST_PORT: port,
    },
    stdio: 'inherit',
  })
  exit = once(proc, 'exit')
  const info = await until(() => api().catch(() => false))
  assert.ok(!info.demo && info.learning.ready)
}
async function close() {
  if (proc && proc.exitCode === null) {
    proc.kill('SIGTERM')
    await exit
  }
  proc = null
}
const command = (action, id) => api('learning', { action, id })
try {
  await launch()
  await command('enable')
  const windows = []
  let first
  const regions = ['AT', 'AT', 'AT', 'BE', 'CZ', 'DK', 'ES', 'FR']
  const hashes = new Map()
  for (const [k, region] of regions.entries()) {
    const slots = Array.from({ length: 15 }, (_, i) => 112 * i).filter((t) =>
      data[region + '_load'].slice(t, t + 112).every(Number.isFinite),
    )
    const offsets = slots.slice(k < 3 ? 4 * k : 0, (k < 3 ? 4 * k : 0) + 4)
    assert.equal(offsets.length, 4)
    for (let i = 0; i < 4; i++) {
      const offset = offsets[i]
      const xs = data[region + '_load'].slice(offset, offset + 112)
      assert.ok(xs.every(Number.isFinite))
      const question = 'Can we forecast the next six-hour electricity demand observation?'
      const sources = [
        {
          kind: 'Table',
          label: region + ' load',
          locator:
            'Open Power System Data · 2020-10-06 · ' +
            region +
            '_load_actual_entsoe_transparency · ' +
            offset,
          text: 'Hour,Load MW\n' + xs.map((v, t) => [6 * t, v].join(',')).join('\n'),
        },
      ]
      const plan = { ...routePlan(question, sources), brief: true, mode: 'once' }
      assert.equal(plan.method, 'outlook')
      const { id } = await api('run', { question, plan, sources, auto: true, glimmer: false })
      first ??= id
      await until(async () => {
        const { pkg } = await api('runs/' + id)
        if (['failed', 'stopped'].includes(pkg.record.status)) throw Error(pkg.record.reason)
        if (pkg.record.status !== 'complete') return false
        verify(pkg)
        assert.equal(pkg.record.steps.at(-1).artifact.feedback.rows.length, 102)
        return true
      })
    }
    const last = await until(async () => {
      const { learning: l } = await api()
      if (l.last?.state === 'failed') throw Error(JSON.stringify(l.last))
      return l.counts.used === 4 * (k + 1) && l.last?.state === 'quarantined' && l.last
    })
    const path = join(root, 'local/private', last.id, 'replay.json')
    assert.equal(hash(readFileSync(path)), last.details.replay)
    const successor = JSON.parse(readFileSync(path)).successor
    const weights = hash(JSON.stringify(successor))
    const from = hashes.get(last.details.parent)
    if (last.details.parent) assert.equal(last.details.feedback.priorDigest, from)
    hashes.set(last.id, weights)
    windows.push({
      id: last.id,
      region,
      offsets,
      weights,
      feedback: last.details.feedback,
      parent: last.details.parent,
      retained: last.details.acceptedForReplay,
      replay: last.details.replay,
    })
    console.log('verified window', k + 1, last.details.feedback)
    await close()
    await launch()
    assert.equal((await api()).learning.last.details.replay, last.details.replay)
  }
  await command('pause')
  await command('exclude', first)
  assert.equal((await api()).learning.last.state, 'revoked')
  for (const w of windows) assert.ok(!existsSync(join(root, 'local/private', w.id)))
  assert.ok(
    windows.some(
      (w, i) =>
        w.weights !== w.feedback.priorDigest && windows[i + 1]?.feedback.priorDigest === w.weights,
    ),
  )
  const demonstrations = []
  const series = JSON.parse(readFileSync(join(dir, 'series.json')))
  for (const [name, values] of Object.entries(series)) {
    const [channel, xs] = Object.entries(values)[0]
    const offset = xs.findIndex(
      (_, i) => i + 112 <= xs.length && xs.slice(i, i + 112).every(Number.isFinite),
    )
    assert.ok(offset >= 0)
    const question = 'Can we forecast the next six-hour observation from this series?'
    const sources = [
      {
        kind: 'Sealed audit',
        label: channel,
        locator: 'UCI · ' + name + ' · ' + offset,
        text:
          'Hour,' +
          channel +
          '\n' +
          xs
            .slice(offset, offset + 112)
            .map((v, t) => [6 * t, v].join(','))
            .join('\n'),
      },
    ]
    const plan = { ...routePlan(question, sources), brief: true, mode: 'once' }
    const { id } = await api('run', { question, plan, sources, auto: true, glimmer: false })
    const pkg = await until(async () => {
      const { pkg } = await api('runs/' + id)
      if (['failed', 'stopped'].includes(pkg.record.status)) throw Error(pkg.record.reason)
      return pkg.record.status === 'complete' && pkg
    })
    verify(pkg)
    const { feedback, rows } = pkg.record.steps.at(-1).artifact
    assert.equal(feedback.rows.length, 102)
    for (const [i, r] of rows.entries()) {
      const h = xs.slice(offset + i, offset + i + 10)
      const scale = h.slice(1).reduce((s, x, j) => s + Math.abs(x - h[j]), 0) / 9
      const test = feedback.rows[i],
        err = Math.abs(test.value - r.actual)
      assert.equal(test.loss[0], err ? err / (err + scale) : 0)
      assert.equal(test.loss[1], (test.increase - Number(r.actual > h.at(-1))) ** 2)
    }
    demonstrations.push({ name, channel, offset, scores: feedback.scores })
  }
  assert.equal((await api()).learning.last.state, 'revoked')
  writeFileSync(
    join(dir, 'native-learning.json'),
    JSON.stringify(
      {
        observations: regions.length * 448,
        explorations: regions.length * 4,
        restarts: regions.length,
        windows,
        withdrawal: true,
        demonstrations,
      },
      null,
      2,
    ) + '\n',
  )
} finally {
  await close()
  rmSync(root, { recursive: true, force: true })
}
