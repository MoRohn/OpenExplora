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
const root = mkdtempSync(join(tmpdir(), 'explora-inquiry-'))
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
  const windows = [],
    first = {}
  const sets = { signals: 'pulsars', designs: 'gpu', papers: 'links-train' }
  const checker = await api('checker')
  for (const [kind, name] of Object.entries(sets)) {
    const inputs = JSON.parse(readFileSync(join(dir, name + '.json')))
    let last = null,
      index = 0
    for (let round = 0; round < 3; round++) {
      let accepted = 0
      while (accepted < 4) {
        const { question, text, group } = inputs[index++]
        const sources = [{ label: name, kind: 'Table', locator: name + ' ' + group, text }]
        const plan = { ...routePlan(question, sources), brief: true, mode: 'once' }
        assert.equal(plan.method, 'inquiry')
        const { id } = await api('run', { question, plan, sources, auto: true, glimmer: false })
        const { pkg, lesson } = await until(async () => {
          const data = await api('runs/' + id)
          if (['failed', 'stopped'].includes(data.pkg.record.status))
            throw Error(data.pkg.record.reason)
          if (data.pkg.record.status === 'complete') return data
        })
        verify(pkg)
        assert.equal(pkg.story.type, 'inquiry')
        assert.equal(pkg.story.decision.artifact.all.length, 8)
        if (lesson.state === 'duplicate') continue
        assert.match(lesson.note, /Local shadow/)
        if (!first[kind]) {
          first[kind] = id
          await replay(pkg, checker, kind)
        }
        accepted++
      }
      const step = await until(async () => {
        const family = (await api()).learning.inquiry.families.find((f) => f.kind === kind)
        return family?.windows === round + 1 && family
      })
      if (last) assert.equal(last, step.latest.parent)
      last = step.latest.successor
      windows.push(step)
      console.log(kind, round + 1, step.latest.accepted)
      await close()
      await launch()
      assert.deepEqual(
        (await api()).learning.inquiry.families.find((f) => f.kind === kind),
        step,
      )
    }
  }
  await command('pause')
  for (const [kind, id] of Object.entries(first)) {
    await command('exclude', id)
    assert.ok(!(await api()).learning.inquiry.families.some((f) => f.kind === kind))
  }
  writeFileSync(
    join(dir, 'native.json'),
    JSON.stringify(
      {
        windows,
        verified: windows.length * 4,
        restarts: windows.length,
        offline: Object.keys(first),
        withdrawal: true,
      },
      null,
      2,
    ) + '\n',
  )
} finally {
  await close()
  rmSync(root, { recursive: true, force: true })
}
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { dossier } from '../../web/dossier.js'
import { unzipSync } from 'fflate'
async function replay(pkg, checker, kind) {
  const real = globalThis.fetch
  let zip
  try {
    globalThis.fetch = (path, ...args) => real(new URL(path, origin), ...args)
    zip = await dossier(pkg, checker)
  } finally {
    globalThis.fetch = real
  }
  const cwd = join(root, kind)
  for (const [name, v] of Object.entries(unzipSync(zip))) {
    const f = join(cwd, name)
    assert.ok(f.startsWith(cwd + '/'))
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, v)
  }
  assert.ok(existsSync(join(cwd, 'review.csv')) && existsSync(join(cwd, 'inspections.csv')))
  console.log(
    execFileSync(process.execPath, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
      cwd,
      encoding: 'utf8',
    }),
  )
  writeFileSync(join(dir, kind + '.zip'), zip)
}
