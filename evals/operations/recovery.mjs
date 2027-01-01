// All mutations, crashes and injected faults are confined to temporary loopback replicas.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { snapshot, restore } from '../../ops/archive.mjs'
import { probe, incidents, dispatch } from '../../ops/monitor.mjs'
import { studyInputs, featuredStudies } from '../../web/featured-studies.js'
import { revised } from '../../web/research-fixtures.js'
import { routePlan, withDirection } from '../../web/guide.js'
import { pack, verify } from '../../engine/record.mjs'
import { documents } from '../../web/outputs.js'
const out = resolve(process.argv[2]),
  root = mkdtempSync(join(tmpdir(), 'oe-rehearsal-')),
  data = join(root, 'data')
const port = 48000 + Math.floor(Math.random() * 1500),
  origin = 'http://127.0.0.1:' + port
const report = { start: Date.now(), timeline: [], receipt: 'local test sink only' }
function log(event) {
  report.timeline.push({ event, ms: Date.now() - report.start })
  console.log(event)
}
const browser = await chromium.launch(process.env.CI ? {} : { channel: 'chrome' })
let child, exited, revision
function copy(tag, src = '.') {
  const dest = join(root, tag)
  mkdirSync(dest)
  for (const name of [
    'web',
    'engine',
    'package.json',
    'server.mjs',
    'learning/bases.json',
    'LICENSE',
    'NOTICE',
  ])
    cpSync(join(src, name), join(dest, name), { recursive: true })
  return dest
}
async function start(dir, profile = data, enabled = false) {
  child = spawn(process.execPath, ['server.mjs', '--public'], {
    cwd: dir,
    env: {
      HOME: root,
      OE_DATA: profile,
      PORT: String(port),
      OE_REUSE: '1',
      OE_CANARY: enabled ? '1' : '0',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  exited = once(child, 'exit')
  await Promise.race([
    once(child.stdout, 'data'),
    exited.then(() => {
      throw Error('Child exited')
    }),
  ])
  revision = (await (await fetch(origin + '/healthz')).json()).revision
  log('serving ' + revision.slice(0, 12))
}
async function stop(signal = 'SIGTERM') {
  child.kill(signal)
  await exited
  child = null
}
async function api(path, job, cookie = '') {
  const r = await fetch(origin + '/api/' + path, {
    method: job ? 'POST' : 'GET',
    headers: { origin, cookie, 'X-OpenExplora': '1' },
    body: job ? JSON.stringify(job) : undefined,
    signal: AbortSignal.timeout(3000),
  })
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get('set-cookie')?.split(';')[0],
  }
}
async function poll(f, timeout = 15000) {
  const t = Date.now()
  do {
    if (await f()) return
    await sleep(100)
  } while (Date.now() - t < timeout)
  throw Error('Rehearsal timeout: ' + f.toString().slice(0, 110))
}
function job(i) {
  const d = i < 0 ? revised : studyInputs(featuredStudies[i])
  const plan = withDirection(routePlan(d.question, d.sources), i < 0 ? 'deep' : 'focused', true)
  if (i < 0) plan.method = 'research'
  return {
    question: d.question,
    sources: d.sources,
    plan,
    ticket: crypto.randomUUID(),
    retention: 'inactive-90d', consent: true,
  }
}
async function replay(id) {
  const {
    data: { pkg },
  } = await api('runs/' + id)
  if (['queued', 'waiting'].includes(pkg.record.status)) return false
  assert.equal(pkg.record.status, 'complete', pkg.record.reason)
  assert.ok(verify(pkg).verified)
  assert.equal(pkg.sha256, pack(pkg.record).sha256)
  assert.ok(documents(pkg)['finding.md'])
  return true
}
const state = {},
  logs = [],
  send = async (route, m) => {
    if (route === 'page') return false
    logs.push([route, m.kind])
    return true
  }
try {
  const prior = copy('prior', process.argv[3] || '.'),
    candidate = copy('candidate')
  const file = join(candidate, 'engine/worker.mjs')
  const clean = readFileSync(file, 'utf8')
  // Workers lack write access. Inject the interruption into the temporary supervisor instead.
  writeFileSync(file, clean)
  const supervisor = join(candidate, 'engine/queue.mjs')
  const original = readFileSync(supervisor, 'utf8')
  const fault = join(root, 'interrupted')
  assert.ok(original.includes('metrics.steps++'))
  writeFileSync(
    supervisor,
    original.replace(
      'metrics.steps++',
      `if(isPublic&&!fs.existsSync(${JSON.stringify(fault)})){fs.writeFileSync(${JSON.stringify(fault)},'once');throw Object.assign(Error('interrupted'),{code:'OE_WORKER_EXIT'})} metrics.steps++`,
    ),
  )
  const reverse = process.env.OE_REVERSE === '1'
  const entry = join(prior, 'server.mjs')
  const before = readFileSync(entry, 'utf8')
  if (reverse) {
    assert.ok(before.includes('return { id: r.id }'))
    writeFileSync(entry, before.replace('return { id: r.id }', "process.kill(process.pid, 'SIGKILL')"))
  }
  await start(prior)
  const previous = revision
  const old = await browser.newPage()
  await old.goto(origin)
  await old.waitForSelector('#question')
  const accepted = []
  for (const i of reverse ? [2, 0, 1, -1] : [-1, 0, 1, 2]) {
    const cookie = (await api('info')).cookie,
      d = job(i)
    if (reverse && !accepted.length) {
      await assert.rejects(api('run', d, cookie))
      assert.equal((await exited)[1], 'SIGKILL')
      child = null
      const db = new DatabaseSync(join(data, 'public/archive.sqlite'), { readOnly: true })
      assert.equal(db.prepare('select count(*) n from receipts').get().n, 1)
      db.close()
      writeFileSync(entry, before)
      await start(prior)
      log('lost response after durable receipt, retrying same ticket')
    }
    const a = await api('run', d, cookie)
    assert.equal(a.status, 200, JSON.stringify(a.data))
    accepted.push({ cookie, d, id: a.data.id })
  }
  log('four acknowledged')
  await stop('SIGKILL')
  await start(candidate)
  for (const { cookie, d, id } of accepted) assert.equal((await api('run', d, cookie)).data.id, id)
  await Promise.all(accepted.map(({ id }) => poll(() => replay(id))))
  assert.ok(existsSync(fault))
  const first = accepted[0].id
  const oldRead = async (page) =>
    page.evaluate(
      async (id) => (await (await fetch('/api/runs/' + id)).json()).pkg.record.status,
      first,
    )
  assert.equal(await oldRead(old), 'complete')
  await old.evaluate((id) => (location.hash = 'run/' + id), first)
  await old.waitForSelector('.story', { timeout: 8000 })
  const newest = await browser.newPage()
  await newest.goto(origin)
  const sql = new DatabaseSync(join(data, 'public/archive.sqlite'), { readOnly: true })
  const get = (q) => sql.prepare(q).get().n
  assert.equal(get("select count(*) n from attempts where outcome='failed'"), 1)
  assert.equal(get("select count(*) n from attempts where outcome='active'"), 0)
  assert.equal(
    get(
      "select count(*) n from (select run,step,count(*) c from attempts where outcome='committed' group by run,step having c>1)",
    ),
    0,
  )
  assert.equal(get('select sum(ms) n from usage'), get('select sum(ms) n from attempts'))
  assert.equal(get('select count(*) n from receipts'), 4)
  report.attempts = sql.prepare('select outcome,count(*) n from attempts group by outcome').all()
  sql.close()
  log('reconciled old client, retry, charges and committed steps')
  const saved = join(root, 'snapshot')
  report.backup = await snapshot(join(data, 'public'), saved, revision)
  child.kill('SIGUSR2')
  await poll(async () => (await fetch(origin + '/readyz')).status === 503)
  const extra = job(0),
    newCookie = (await api('info')).cookie
  assert.equal((await api('run', extra, newCookie)).status, 503)
  assert.equal((await api('info', undefined, newCookie)).data.publication, undefined)
  assert.ok(await replay(first))
  await stop()
  writeFileSync(supervisor, original)
  writeFileSync(file, clean.replace('verify(data)', "(()=>{throw Error('Verifier fixture')})()"))
  await start(candidate, data, true)
  const t = Date.now()
  await poll(
    async () => (await (await fetch(origin + '/readyz')).json()).canaryFailures >= 2,
    60000,
  )
  assert.ok((await fetch(origin)).ok)
  assert.ok((await fetch(origin + '/healthz')).ok)
  assert.ok(await replay(first))
  const cfg = {
    environment: 'isolated',
    origin,
    previous,
    current: revision,
    runbook: 'local',
    evidence: 'timeline',
  }
  const bad = await probe(cfg)
  assert.ok(bad.includes('verifier'))
  incidents(state, bad, Date.now(), cfg)
  await poll(async () => (await fetch(origin + '/readyz')).status === 503, 12000)
  assert.equal((await api('run', extra, newCookie)).status, 503)
  await poll(async () => {
    const now = Date.now()
    await dispatch(state, incidents(state, await probe(cfg), now, cfg), now, cfg, send)
    return logs.length
  }, 42000)
  report.detectMs = Date.now() - t
  assert.ok(report.detectMs < 300000)
  log('verifier outage, reads available, intake paused, local fallback received')
  await stop()
  writeFileSync(file, clean)
  await start(prior)
  assert.equal(await oldRead(newest), 'complete')
  for (const { id } of accepted) assert.ok(await replay(id))
  await stop()
  log('rolled back binary on current archive')
  const startRestore = Date.now()
  const restored = join(root, 'restore')
  mkdirSync(restored)
  report.restore = restore(saved, join(restored, 'public'))
  assert.throws(() => restore(saved, join(restored, 'public')))
  await start(candidate, restored, true)
  for (const { id } of accepted) assert.ok(await replay(id))
  report.restoreMs = Date.now() - startRestore
  const extraRun = await api('run', extra, newCookie)
  assert.equal(extraRun.status, 200)
  await poll(() => replay(extraRun.data.id))
  cfg.current = revision
  await poll(async () => !(await probe(cfg)).length, 25000)
  await poll(async () => {
    const now = Date.now()
    await dispatch(state, incidents(state, await probe(cfg), now), now, cfg, send)
    return logs.some((x) => x[1] === 'resolved')
  }, 40000)
  assert.equal((await api('runs')).data.length, 5)
  report.logs = logs
  log('verified restoration and recovery')
  report.pass = true
} finally {
  if (child) await stop('SIGKILL')
  await browser.close()
  writeFileSync(out, JSON.stringify(report, null, 2))
  rmSync(root, { recursive: true, force: true })
}
