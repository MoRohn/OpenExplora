// Independently check packaged operations with disposable Libraries. Never open the owner's profile.
import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { verify, hash } from '../../engine/record.mjs'
import { routePlan } from '../../web/guide.js'
import { input, check } from './classification.mjs'
const [apps, out, uat, gates, transfers, old] = process.argv.slice(2).map((x) => resolve(x))
const read = (p) => JSON.parse(readFileSync(p))
const tmp = mkdtempSync(join(tmpdir(), 'oe-accept-'))
const save = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2))
const browser = await chromium.launch({ channel: 'chrome' })
let child, quit, origin, p, home, dir, report, app
const api = async (path = 'info', body) => {
  const res = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'X-OpenExplora': '1' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
const click = (id) =>
  p
    .locator('[data-do="' + id + '"]:visible')
    .first()
    .click()
async function until(fn) {
  for (let i = 0; i < 200; i++) {
    const v = await fn()
    if (v) return v
    await delay(100)
  }
  throw Error('Timeout ' + String(fn))
}
async function start(edition, profile, legacy = false) {
  home = profile
  mkdirSync(home, { recursive: true })
  writeFileSync(join(home, '.isolated-study'), '')
  const port = 48000 + Math.floor(Math.random() * 1980)
  origin = 'http://127.0.0.1:' + port
  if (await api().catch(() => false)) throw Error('Occupied port')
  app = legacy
    ? old
    : join(apps, existsSync(join(apps, edition)) ? edition : '', 'OpenExplora ' + edition + '.app')
  const exe = join(app, 'Contents/MacOS/OpenExplora')
  const t = performance.now()
  child = spawn(
    '/usr/bin/sandbox-exec',
    [
      '-p',
      '(version 1)(allow default)(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))',
      exe,
    ],
    {
      env: { HOME: process.env.HOME, OE_TEST_PROFILE: home, OE_TEST_PORT: String(port) },
      stdio: 'inherit',
    },
  )
  quit = once(child, 'exit')
  let info
  for (let i = 0; i < 2500; i++) {
    if (child.exitCode !== null) throw Error('Failed to launch')
    info = await api().catch(() => null)
    if (info) break
    await delay(100)
  }
  assert.ok(info && !info.demo)
  if (!legacy) assert.equal(info.edition, edition.toLowerCase())
  report.launch.push([edition, Math.round(performance.now() - t)])
  p = await browser.newPage({ acceptDownloads: true })
  p.setDefaultTimeout(9000)
  p.on('pageerror', (e) => {
    report.errors.push(e.message)
    console.error(e.message)
  })
  await p.context().route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(origin + '/')
      ? r.continue()
      : r.abort(),
  )
  await p.goto(origin)
  await p.waitForSelector('#question')
}
async function close() {
  if (p) {
    await p.close()
    p = null
  }
  if (child) {
    if (child.exitCode === null) child.kill()
    await quit
    child = null
  }
}
const get = (id) => api('runs/' + id)
const done = (id) =>
  until(async () => {
    const { pkg } = await get(id)
    if (['failed', 'stopped'].includes(pkg.record.status))
      throw Error(pkg.record.reason || pkg.record.status)
    if (pkg.record.status !== 'complete') return
    verify(pkg)
    return pkg
  })
async function display(id) {
  await p.goto(origin + '/#run/' + id)
  await p.reload()
  await p.waitForSelector('.story')
  assert.doesNotMatch(await p.innerText('body'), /undefined rows|NaN of/)
}
async function download(button, name) {
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    button === 'export' ? p.locator('dialog[open] [data-do=export]').click() : click(button),
  ])
  const path = join(dir, name)
  await file.saveAs(path)
  return read(path)
}
async function audit() {
  const expected = read('docs/learning/annual.json').transfer
  await click('all')
  await click('cohort')
  await p.waitForSelector('[data-do=cohort-file]')
  await p.screenshot({ path: join(dir, 'annual.png') })
  const result = await download('cohort-file', 'annual.json')
  for (const [k, v] of Object.entries({ summary: result.summary, ...result.indicators })) {
    const ref = k === 'summary' ? expected.summary : expected.indicators[k]
    for (const field of ['n', 'current', 'ref']) assert.deepEqual(v[field], ref[field])
  }
  assert.equal(hash(JSON.stringify(result.rows)), result.rowsSHA256)
  report.annual = {
    ...result.summary,
    byIndicator: Object.keys(result.indicators).length,
    sha: result.rowsSHA256,
  }
  await p.keyboard.press('Escape')
}
async function controls() {
  const { DatabaseSync } = await import('node:sqlite')
  const future = join(tmp, 'future-' + report.launch.length + '-' + crypto.randomUUID())
  mkdirSync(join(future, 'local'), { recursive: true })
  const db = new DatabaseSync(join(future, 'local/archive.sqlite'))
  db.exec('PRAGMA user_version=900')
  db.close()
  const cwd = join(app, 'Contents/Resources')
  for (const [dest, key, msg] of [
    [home, 'G15', /already open/],
    [future, 'G16', /newer OpenExplora/],
  ]) {
    const cp = spawn(join(cwd, 'node'), ['server.mjs'], {
      cwd,
      env: { HOME: tmp, OE_DATA: dest, PORT: '0', OE_BUNDLE: '1' },
      timeout: 9000,
    })
    const ended = once(cp, 'exit')
    let errors = ''
    cp.stderr.on('data', (b) => (errors += b))
    const [code] = await ended
    assert.equal(code, 1)
    assert.match(errors, msg)
    report[key] = errors.split('\n').find((t) => t.startsWith('Error:'))
  }
  const { transfer, revised } = await import('../../web/research-fixtures.js')
  const run = async (x, auto, lesson) => {
    const plan = { ...routePlan(x.question, x.sources), brief: true, method: 'research', lesson }
    return done((await api('run', { ...x, auto, plan })).id)
  }
  const originRun = await run(revised, false, false)
  assert.ok((await api('lesson', { id: originRun.record.id, action: 'learn' })).enabled)
  assert.equal((await run(transfer, true, true)).story.analysis.status, 'supported')
  assert.ok(!(await api('lesson', { id: originRun.record.id, action: 'rollback' })).enabled)
  const reset = await run(transfer, true, false)
  assert.equal(reset.story.analysis.status, 'unavailable')
  report.G17 = {
    id: reset.record.id,
    status: reset.story.analysis.status,
    policy: reset.record.steps[0].artifact.policy,
  }
}

async function historical() {
  const fixtures = join(uat, 'review/fixtures')
  const choices = read(join(uat, 'review/inputs/questions.json'))
  const independent = read(join(uat, 'evidence/independent.json'))
  report.uat = {}
  for (const name of ['dense.pdf', '13.pdf', 'log.xlsx', 'temp.xlsx', 'bad.xlsx', '30001.txt']) {
    const bytes = readFileSync(join(fixtures, name)).toString('base64')
    const result = await p.evaluate(
      async ({ bytes, name }) => {
        const { extract } = await import('/intake.js')
        const s = { text: '' }
        try {
          await extract(new File([Uint8Array.from(atob(bytes), (v) => v.charCodeAt(0))], name), s)
        } catch (e) {
          s.error = e.message
        }
        return s
      },
      { bytes, name },
    )
    if (name === '13.pdf') assert.match(result.text, /Page 13 CORRECTION/)
    else {
      assert.equal(result.text, '')
      assert.ok(result.error)
    }
    if (['log.xlsx', 'temp.xlsx'].includes(name)) {
      const text = JSON.stringify(result.sheets)
      for (const k of ['North, Bay', 'GS2', 'Correction 9 kW', '2026-12-01', 'unverified cache'])
        assert.ok(text.includes(k), k)
    }
    report.uat[name] = result
  }
  const size = p.viewportSize()
  await p.setViewportSize({ width: 390, height: 844 })
  const text = '서울에서 자전거를 타는 이유는? 🚲'
  const draft = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('oe-local-question-v1')))
  const reload = async () => {
    await p.reload()
    await p.waitForSelector('#question')
    assert.equal(await p.locator('#chips button').count(), 0)
  }
  await p.fill('#question', text)
  assert.equal(await draft(), null)
  await click('attach')
  const [picker] = await Promise.all([p.waitForEvent('filechooser'), click('files')])
  await picker.setFiles({
    name: 'never-saved.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('private-marker'),
  })
  await p.locator('dialog[open] #extract').waitFor()
  assert.equal(await p.inputValue('#extract'), 'private-marker')
  await p.keyboard.press('Escape')
  await p.locator('#chips').getByText(/Ready/).waitFor()
  await click('save-draft')
  const saved = await draft()
  assert.deepEqual(Object.keys(saved).sort(), ['expires', 'text'])
  assert.equal(saved.text, text)
  assert.ok(Math.abs(saved.expires - Date.now() - 1800000) < 5000)
  await reload()
  await click('recover-draft')
  assert.equal(await p.inputValue('#question'), text)
  await click('discard-draft')
  await reload()
  assert.equal(await p.locator('[data-do=recover-draft]').count(), 0)
  await p.fill('#question', text)
  await click('save-draft')
  // Exercise expiry without claiming 30 minutes of elapsed time.
  await p.evaluate(() => {
    const k = 'oe-local-question-v1'
    sessionStorage.setItem(
      k,
      JSON.stringify({ ...JSON.parse(sessionStorage.getItem(k)), expires: Date.now() - 1 }),
    )
  })
  await reload()
  assert.equal(await draft(), null)
  assert.equal(await p.locator('[data-do=recover-draft]').count(), 0)
  await p.fill('#question', text)
  await p.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage denied', 'SecurityError')
    }
  })
  await click('save-draft')
  await p.locator('#toast').filter({ hasText: 'Storage denied' }).waitFor()
  assert.equal(await draft(), null)
  assert.equal(await p.inputValue('#question'), text)
  await p.setViewportSize(size)
  await reload()
  report.G13 = {
    unicode: true,
    attachmentsExcluded: true,
    simulatedExpiry: true,
    deniedWrite: true,
  }
  report.draft = true
  for (const id of ['E0', 'E1', 'E2', 'S1', 'S2']) {
    const [question, files] = choices[id]
    const sources = files.map((file) => ({
      text: readFileSync(join(uat, 'review/inputs', file), 'utf8'),
      label: file,
      kind: 'Text',
      locator: 'Document',
    }))
    const r = await api('run', { question, sources, plan: routePlan(question, sources) })
    const pkg = await done(r.id)
    await display(r.id)
    const a = pkg.record.steps.at(-1).artifact
    if (id === 'E0') assert.match(pkg.story.title, /open/)
    else if (id.startsWith('E'))
      assert.deepEqual(
        pkg.story.decision.artifact.options.map((x) => [x.late, +(x.elapsed * 60).toFixed(8)]),
        independent[id].expected,
      )
    else {
      for (const [k, field] of [
        ['mae', 'mae'],
        ['baseline', 'carry'],
        ['brier', 'brier'],
      ])
        assert.ok(Math.abs(a[k] - independent[id][field]) < 1e-6)
      await click('verify')
      await p
        .getByText(new RegExp('and ' + a.count + ' forecasts'))
        .first()
        .waitFor()
      await p.screenshot({ path: join(dir, id + '-verify.png') })
    }
    report.uat[id] = { title: pkg.story.title, sha: pkg.sha256 }
    save(join(dir, id + '.json'), pkg)
  }
}

async function classify() {
  for (const name of ['iris', 'wine']) {
    const body = { ...input(uat, name), ticket: crypto.randomUUID() }
    const replies = await Promise.all([api('run', body), api('run', body), api('run', body)])
    const { id } = replies[0]
    assert.ok(replies.every((x) => x.id === id))
    await assert.rejects(api('run', { ...body, question: 'Changed question' }), /ticket/)
    const pkg = await done(id)
    assert.ok(!pkg.record.model)
    report[name] = check(uat, name, pkg, dir)
    await display(id)
    assert.equal(
      await p.locator('.story.classifier [aria-label="Test predictions"] tbody tr').count(),
      report[name].n,
    )
    await p.screenshot({ path: join(dir, name + '.png') })
    report.retry = { id, body }
  }
}
async function numeric(name) {
  const sources = read(join(gates, 'inputs.json'))[name]
  const rows = (report[name] = [])
  let root
  const question =
    name === 'press'
      ? 'Which press completed comparable jobs faster?'
      : 'How does demand differ between zones A and B at comparable times?'
  const submit = (source) => {
    const ask = source === sources[0] ? question : 'Which observations are recorded?'
    const plan = { ...routePlan(ask, [source]), mode: source === sources[0] ? 'keep' : 'once' }
    return api('run', { question: ask, sources: [source], plan, ticket: crypto.randomUUID() })
  }
  for (let i = 0; i < 3; i++) {
    const { id } = await submit(sources[i])
    root ??= id
    await done(id)
    const state = await until(async () => {
      const s = (await get(root)).standing
      return s?.revision === i + 1 && s.state === 'sleeping' && s
    })
    const pkg = await done(state.current)
    await display(state.current)
    await click('actions')
    const copy = await download('export', name + '-' + i + '.json')
    assert.deepEqual(copy, pkg)
    verify(copy)
    await p.keyboard.press('Escape')
    const actual = {
      overall: pkg.record.assembly.delta,
      ...Object.fromEntries(
        (pkg.record.steps.at(-1).artifact.matched || []).map((x) => [x.name, x.delta]),
      ),
    }
    const expected = read(join(gates, 'oracle.json'))[name][i]
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort())
    for (const [k, v] of Object.entries(expected)) {
      const [a, b = 1] = v.split('/').map(Number)
      assert.ok(Math.abs(actual[k] - a / b) < 1e-8)
    }
    rows.push({
      id: state.current,
      sha: pkg.sha256,
      actual,
      title: pkg.story.title,
      history: state.history.length,
    })
    console.log(name, i, actual, pkg.story.title)
    await p.screenshot({ path: join(dir, name + i + '.png') })
    await click('assembly')
    await delay(200)
    assert.doesNotMatch(await p.innerText('body'), /undefined rows|NaN of/)
    if (!i) {
      const inspected = await api('inspect', copy)
      assert.equal(inspected.title, pkg.story.title)
    }
  }
  const patch = sources[2]
  for (const extra of [
    patch,
    { ...patch, locator: patch.locator.replace(name, 'another') },
    { ...patch, text: patch.text.replace(/\n[^,]+,/, '\nZ99,') },
    { ...patch, text: patch.text + '1' },
    { ...sources[1], text: sources[1].text.replace(/,[^,]+$/, ' ,') },
  ]) {
    try {
      const { id } = await submit(extra)
      await done(id)
    } catch (e) {
      console.log('denied', e.message)
    }
  }
  await delay(500)
  const latest = (await get(root)).standing
  assert.equal(latest.revision, 3)
  assert.equal(latest.current, rows[2].id)
  await api('directive', { id: root, action: 'pause' })
  assert.equal((await get(root)).standing.state, 'paused')
}
async function reopen() {
  for (const name of ['press', 'load']) {
    for (const row of report[name]) assert.equal((await done(row.id)).sha256, row.sha)
    const id = report[name][0].id
    const state = (await get(id)).standing
    assert.equal(state.revision, 3)
    assert.equal(state.state, 'paused')
    await display(state.current)
    await api('directive', { id, action: 'stop' })
    assert.equal((await get(id)).standing.state, 'stopped')
  }
  assert.equal((await api('run', report.retry.body)).id, report.retry.id)
}
async function handoff(file) {
  const x = read(file)
  await p.goto(origin)
  const event = p.waitForEvent('filechooser')
  await click('import')
  await (await event).setFiles(file)
  await p.waitForSelector('.story')
  const id = new URL(p.url()).hash.split('/')[1]
  const pkg = await done(id)
  assert.equal(pkg.record.imported.sha256, x.sha256)
  assert.deepEqual(pkg.record.steps, x.record.steps)
  assert.equal(pkg.record.parent, x.record.id)
  assert.equal(pkg.record.accepted.mode, 'none')
  assert.equal((await api('import', x)).id, id)
  await assert.rejects(api('import', { ...x, format: 'openexplora/900' }))
  await assert.rejects(api('import', { ...x, sha256: 'altered' }))
  assert.equal((await get(id)).standing, null)
  await click('actions')
  const fileName = 'copy-' + report.transfers.length + '.json'
  const again = await download('export', fileName)
  assert.deepEqual(again, pkg)
  verify(again)
  await p.keyboard.press('Escape')
  report.transfers.push({
    fileName,
    from: x.record.environment.edition || x.format,
    source: x.sha256,
    copy: pkg.sha256,
  })
}
mkdirSync(out, { recursive: true })
try {
  for (const edition of ['Lite', 'Standard']) {
    console.log('Testing', edition)
    dir = join(out, edition)
    mkdirSync(dir, { recursive: true })
    const original = join(tmp, edition),
      other = edition === 'Lite' ? 'Standard' : 'Lite'
    report = { launch: [], errors: [], transfers: [] }
    try {
      if (old) {
        await start('Legacy', original, true)
        const { id } = await api('import', read('examples/public.json'))
        const before = await done(id)
        await close()
        execFileSync('cp', ['-cR', original, original + '-old'])
        report.upgrade = { id, hash: before.sha256 }
      }
      await start(edition, original)
      if (old) assert.equal((await done(report.upgrade.id)).sha256, report.upgrade.hash)
      await audit()
      await controls()
      await historical()
      await classify()
      for (const name of ['press', 'load']) await numeric(name)
      await close()
      execFileSync('cp', ['-cR', original, original + '-copy'])
      await start(other, original)
      await reopen()
      await close()
      await start(edition, original + '-copy')
      await reopen()
      report.restored = true
      await close()
      if (old) {
        await start('Legacy', original + '-old', true)
        assert.equal((await done(report.upgrade.id)).sha256, report.upgrade.hash)
        report.rollback = true
        await close()
      }
      if (transfers) {
        await start(edition, original + '-recipient')
        for (const name of ['lite', 'glimmer'])
          await handoff(join(transfers, name + '.openexplora'))
        await handoff(resolve('examples/public.json'))
        await handoff(resolve('examples/replay.json'))
        assert.equal((await api('continuity')).directives.length, 0)
      }
      assert.deepEqual(report.errors, [])
      report.pass = true
    } catch (e) {
      console.error(e)
      report.error = e.message
      process.exitCode = 1
    } finally {
      await close()
      if (report.retry) delete report.retry.body
      save(join(dir, 'result.json'), report)
    }
  }
} finally {
  await browser.close()
  rmSync(tmp, { recursive: true, force: true })
}
