// Launch only a separate signed candidate, with a new disposable profile.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { verify } from '../../engine/record.mjs'
import { external } from '../annual/data.mjs'
import { stations } from '../annual/sensors.mjs'

const app = resolve(process.argv[2]),
  out = resolve(process.argv[3])
const dir = mkdtempSync(join(tmpdir(), 'oe-native-'))
const port = 49100 + Math.floor(Math.random() * 450),
  url = 'http://127.0.0.1:' + port
const exe = join(app, 'Contents/MacOS/OpenExplora')
const node = join(app, 'Contents/Resources/node')
const get = async (path = 'info') => {
  const response = await fetch(url + '/api/' + path)
  if (!response.ok) throw Error('Local endpoint ' + response.status)
  return response.json()
}
let proc, quit, browser, context
const report = { cases: [], restarts: 0 }
async function start(demo = false) {
  if (await get().catch(() => false)) throw Error('Port already in use')
  writeFileSync(join(dir, '.isolated-study'), '')
  proc = demo
    ? spawn(node, ['server.mjs', '--public'], {
        cwd: join(app, 'Contents/Resources'),
        env: { HOME: dir, PORT: port, OE_DATA: dir },
        stdio: 'inherit',
      })
    : spawn(exe, [], {
        env: { HOME: process.env.HOME, OE_TEST_PROFILE: dir, OE_TEST_PORT: port },
        stdio: 'inherit',
      })
  quit = once(proc, 'exit')
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) break
    const info = await get().catch(() => false)
    if (info) {
      assert.equal(info.demo, demo)
      assert.ok(!info.model?.installed)
      return
    }
    await sleep(100)
  }
  throw Error('No isolated service')
}
async function stop() {
  if (!proc) return
  proc.kill('SIGTERM')
  await quit
  proc = null
  for (let i = 0; i < 30; i++) {
    if (!(await get().catch(() => false))) return
    await sleep(100)
  }
  throw Error('Service remained after quit')
}
const errors = []
try {
  await start()
  browser = await chromium.launch({ channel: 'chrome' })
  context = await browser.newContext({ viewport: { width: 1190, height: 880 } })
  await context.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(url + '/')
      ? r.continue()
      : r.abort(),
  )
  await context.tracing.start({ screenshots: true, snapshots: true })
  const p = await context.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (k) =>
    p
      .locator('[data-do="' + k + '"]:visible')
      .first()
      .click()
  const wait = async (id, revision) => {
    for (let i = 0; i < 120; i++) {
      const v = await get('runs/' + id)
      if (['stopped', 'failed'].includes(v.pkg.record.status)) throw Error(v.pkg.record.reason)
      if (
        v.pkg.record.status === 'complete' &&
        (!revision || (v.standing?.revision === revision && v.standing.state === 'sleeping'))
      ) {
        verify(v.pkg)
        return v
      }
      await sleep(150)
    }
    throw Error('No committed revision ' + revision)
  }
  const run = async (k, submit = 'run') => {
    const request = p.waitForResponse(url + '/api/run')
    await click(submit)
    const res = await request
    if (!res.ok()) throw Error(await res.text())
    const { id } = await res.json()
    await p.waitForSelector('.story')
    console.log(k, id)
    return id
  }
  async function open(id) {
    await p.goto(url + '/#run/' + id)
    await p.reload()
    await p.waitForSelector('.research-note')
  }
  async function offline(id, name) {
    await open(id)
    await click('outputs')
    const event = p.waitForEvent('download')
    await click('bundle')
    const file = join(dir, name + '.zip'),
      cwd = join(dir, name)
    await (await event).saveAs(file)
    execFileSync('unzip', ['-q', file, '-d', cwd])
    execFileSync(node, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
      cwd,
      env: { HOME: cwd },
    })
    assert.equal(JSON.parse(readFileSync(join(cwd, 'record.json'))).record.id, id)
  }
  await p.goto(url)
  if (await p.locator('dialog[open]').count()) await click('close')
  const values = external().values['AG.PRD.FOOD.XD'].ALB.slice(-22)
  for (const [name, question, unit, from, step, xs] of [
    [
      'annual',
      'When should I trust a learned forecast over a simple baseline for food production in Albania? Can I tell before next year?',
      'Food production index (2014–16 = 100)',
      2001,
      1,
      values,
    ],
    [
      'weather',
      'Can we predict dew point at Wanliu more accurately than the most recent reading?',
      'Dew point °C',
      0,
      6,
      stations.Wanliu.DEWP.slice(5200, 5220),
    ],
  ]) {
    assert.ok(xs.every(Number.isFinite))
    const text = [
      (step === 1 ? 'Year' : 'Hour') + ',' + unit,
      ...xs.map((v, i) => [from + i * step, v].join(',')),
    ].join('\n')
    const t = performance.now()
    await p.goto(url)
    await p.fill('#question', question)
    await click('attach')
    await click('paste')
    await p.fill(
      '#label',
      name === 'annual'
        ? 'World Bank · AG.PRD.FOOD.XD · ALB'
        : 'UCI Beijing · Wanliu · DEWP · slots 5200–5219',
    )
    await p.fill('#extract', text)
    await p.locator('dialog [data-do^="save:"]').click()
    await click('explore')
    await p.locator('.direction').last().click()
    await p.locator('.project-brief:has(#study-focus) summary').click()
    await p.fill('#study-focus', 'Recheck both losses after any correction. Private note.')
    const root = await run(name)
    const before = await wait(root, 1)
    const ms = performance.now() - t
    await open(root)
    await click('revise-series')
    await p.fill('#revised-series', text.replace(/,[^,]+$/, ',' + (xs.at(-1) + 1).toFixed(2)))
    const revision = await run(name + '-controlled-change', 'submit-series')
    await wait(revision)
    const data = await wait(root, 2),
      child = data.standing.current
    const next = await wait(child)
    assert.equal(next.pkg.record.lineage.inputs[0].run, revision)
    assert.equal(next.graph.prior.id, root)
    assert.ok(next.pkg.record.study.contract.brief.includes('Private note'))
    if (report.cases.length)
      assert.equal((await get('runs/' + report.cases[0].root)).standing.history.length, 2)
    await offline(root, name + '-original')
    await offline(child, name + '-revised')
    await open(child)
    const trial = next.pkg.record.steps.at(-1).artifact.feedback
    assert.equal(!!trial, step === 6)
    if (trial) {
      assert.deepEqual(
        trial.rows.at(-1).prior,
        before.pkg.record.steps.at(-1).artifact.feedback.rows.at(-1).prior,
      )
      await p.locator('.feedback-trial summary').click()
      await p.locator('.feedback-trial').screenshot({ path: join(out, 'trial.png') })
      assert.ok((await p.locator('.feedback-trial td.lowest').count()) >= 2)
      report.trial = trial.scores
    }
    await p.getByText('Trace the numbers', { exact: true }).press('Enter')
    await p.locator('.research-note').scrollIntoViewIfNeeded()
    await p.locator('.research-note').screenshot({ path: join(out, name + '.png') })
    await p.setViewportSize({ width: 390, height: 844 })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.locator('.research-note').screenshot({ path: join(out, name + '-phone.png') })
    await p.setViewportSize({ width: 1190, height: 880 })
    await click('actions')
    await click('share')
    assert.equal(await p.inputValue('#share-question'), '')
    assert.equal(await p.inputValue('#share-body-0'), '')
    await p.fill('#share-question', 'Can we replay this public extract?')
    await p.fill('#share-body-0', text)
    await p.fill('#share-credit-0', name + ' public evaluation')
    await click('preview-copy')
    assert.equal(await p.locator('#outgoing').count(), 0)
    await p.check('#rights-0')
    await click('preview-copy')
    const outgoing = await p.innerText('#outgoing')
    assert.equal(JSON.parse(outgoing).sources[0].text, text)
    await p.check('#clear-copy')
    const event = p.waitForEvent('download')
    await click('copyfile')
    assert.equal(readFileSync(await (await event).path(), 'utf8'), outgoing)
    assert.doesNotMatch(outgoing, /Private note|Series revision|previousHash|planner|study.json/)
    await p.keyboard.press('Escape')
    await stop()
    await start()
    report.restarts++
    assert.equal((await wait(root, 2)).standing.current, child)
    const summary = (r) => r.pkg.record.study.sensitivity.pooled
    report.cases.push({
      name,
      root,
      ms,
      controlledLastChange: 1,
      before: summary(before),
      after: summary(next),
      offlineCopies: 2,
      revisionCount: data.standing.history.length,
    })
  }
  await stop()
  await start(true)
  await p.goto(url)
  await p.reload()
  await p.fill('#question', 'How many boxes are needed for this order?')
  await click('explore')
  await click('preview')
  await p.check('#consent')
  const published = await run('disposable-loopback', 'publish-confirm')
  const publicRun = await wait(published)
  assert.ok(!publicRun.pkg.record.study && !publicRun.graph && !publicRun.standing)
  assert.doesNotMatch(
    JSON.stringify(publicRun),
    /Private note|Series revision|previousHash|AG.PRD.FOOD|Wanliu/,
  )
  report.loopback = true
  assert.deepEqual(errors, [])
  writeFileSync(join(out, 'native.json'), JSON.stringify(report, null, 2))
} finally {
  if (context) await context.tracing.stop({ path: join(out, 'native-trace.zip') })
  await browser?.close()
  await stop()
  rmSync(dir, { recursive: true, force: true })
}
