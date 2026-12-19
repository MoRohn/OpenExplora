// Isolated rehearsal. Never points at the user's installed app, archive or website.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { hash, verify } from '../../engine/record.mjs'
const zip = resolve(process.argv[2])
const out = resolve(process.argv[3])
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'oe-journey-'))
const app = join(dir, 'OpenExplora.app')
const report = { screens: {}, leaks: [], errors: [] }
const seed = 48000 + Math.floor(Math.random() * 1800)
const url = (p) => 'http://127.0.0.1:' + p
const browser = await chromium.launch({ channel: 'chrome' })
let proc, dead, ctx, p, origin
const marker = 'PRIVATE-' + randomUUID()
async function stop() {
  if (ctx) {
    await ctx.tracing.stop({ path: join(out, 'trace-' + randomUUID() + '.zip') })
    await ctx.close()
    ctx = null
  }
  if (proc) {
    proc.kill('SIGTERM')
    await dead
    proc = null
  }
}
async function page(port, width = 1360) {
  origin = url(port)
  ctx = await browser.newContext({ viewport: { width, height: 920 }, acceptDownloads: true })
  await ctx.tracing.start({ screenshots: true, snapshots: true })
  await ctx.route('**/*', (route) => {
    const req = route.request()
    if (
      !req.url().startsWith(origin + '/') ||
      (port === seed && req.postData()?.includes(marker))
    ) {
      report.leaks.push(new URL(req.url()).origin)
      return route.abort()
    }
    return route.continue()
  })
  p = await ctx.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror', (err) => report.errors.push(err.message))
  await p.goto(origin)
  await p.waitForSelector('#question')
}
async function start(mac, profile = 'A') {
  const port = mac ? seed + 1 : seed
  const data = join(dir, profile)
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, '.isolated-study'), '')
  const start = performance.now()
  const env = mac
    ? { HOME: process.env.HOME, OE_TEST_PROFILE: data, OE_TEST_PORT: String(port) }
    : { HOME: dir, PORT: String(port), OE_DATA: dir, OE_MAC_ZIP: zip }
  proc = mac
    ? spawn(join(app, 'Contents/MacOS/OpenExplora'), [], { env })
    : spawn(process.execPath, ['--max-old-space-size=128', 'server.mjs', '--public'], { env })
  dead = once(proc, 'exit')
  for (const stream of [proc.stdout, proc.stderr])
    stream.on('data', (buf) => {
      if (buf.toString().includes(marker)) report.leaks.push('log')
    })
  // Optional diagnostic collection past the startup deadline. Keep the original gate.
  const attempts = process.env.OE_DIAGNOSE_BOOT === '1' ? 3600 : 160
  for (let i = 0; i < attempts; i++) {
    if (proc.exitCode !== null) throw Error('Launch failed')
    const info = await fetch(url(port) + '/api/info')
      .then((r) => r.json())
      .catch(() => null)
    if (info) {
      assert.equal(info.demo, !mac)
      assert.equal(info.model?.installed ?? false, false)
      report[mac ? profile + 'StartMs' : 'webStartMs'] = Math.round(performance.now() - start)
      if (i >= 160)
        (report.slowStarts ??= []).push({ profile, ms: Math.round(performance.now() - start) })
      if (mac) report.device = info.hardware
      return page(port)
    }
    await sleep(70)
  }
  throw Error('No isolated server')
}
const click = (id) =>
  p
    .locator('[data-do="' + id + '"]')
    .first()
    .click()
const file = async (id, name) => {
  const save = p.waitForEvent('download')
  await click(id)
  const download = await save
  const path = join(out, name)
  await download.saveAs(path)
  return path
}
const api = async (path, data, client = ctx.request) => {
  const resp = await client.fetch(origin + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    data,
    headers: { origin, 'X-OpenExplora': '1' },
  })
  const result = await resp.json()
  if (!resp.ok()) throw Error(result.error)
  return result
}
const screen = async (key) => {
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(150)
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const result = await new AxeBuilder({ page: p })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  const violations = result.violations
    .filter((x) => ['critical', 'serious'].includes(x.impact))
    .map((x) => [x.id, x.nodes.slice(0, 5).map((n) => n.target)])
  report.screens[key] = { over, violations }
  console.log(key, over, JSON.stringify(violations))
  await p.screenshot({ path: join(out, key + '.png') })
}
const check = async () => {
  await p.waitForSelector('.story.coverage')
  return (await api('runs/' + new URL(p.url()).hash.split('/')[1])).pkg
}
const open = async (f) => {
  const event = p.waitForEvent('filechooser')
  await click('import')
  await (await event).setFiles(f)
  return check()
}
async function checkStudioNavigation() {
  await click('all')
  const panel = p.getByRole('dialog')
  const close = panel.getByRole('button', { name: 'Close', exact: true })
  const before = await close.boundingBox()
  await panel.locator('.entry').last().scrollIntoViewIfNeeded()
  assert.ok(await panel.locator('.example-browser').evaluate((list) => list.scrollTop > 0))
  assert.deepEqual(await close.boundingBox(), before)
  await close.click()
  await panel.waitFor({ state: 'hidden' })

  const [covenant] = await Promise.all([
    ctx.waitForEvent('page'),
    p.locator('a.covenant-link:visible').click(),
  ])
  try {
    for (const region of ['header', 'footer']) {
      if (region === 'footer') await covenant.goto(origin + '/covenant/')
      await covenant.locator(region).getByRole('link', { name: 'Back to Studio' }).click()
      await covenant.waitForSelector('#question')
      assert.equal(covenant.url(), origin + '/#home')
    }
  } finally {
    await covenant.close()
  }
}
try {
  await start(false)
  const publicURL = origin
  await screen('web')
  await checkStudioNavigation()
  await click('mac')
  const artifact = (await api('info')).artifact
  const downloading = p.waitForEvent('download')
  await p.locator('a[download]').click()
  const local = join(dir, 'candidate.zip')
  await (await downloading).saveAs(local)
  assert.equal(hash(readFileSync(local)), artifact.sha256)
  report.archive = artifact
  execFileSync('ditto', ['-x', '-k', local, dir])
  execFileSync('codesign', ['--verify', '--strict', '--deep', app])
  await click('close')
  await p.fill('#question', marker)
  await p.getByRole('link', { name: 'Demo', exact: true }).click()
  await p.waitForSelector('#demo-result')
  await screen('demo')
  assert.match(await p.locator('#demo-result').innerText(), /fell 9.4%/)
  await click('demo-compare')
  assert.match(await p.locator('#demo-result').innerText(), /rose 11.9%/)
  await p.locator('.han a[href="#home"]').click()
  assert.equal(await p.inputValue('#question'), marker)
  await p.locator('a[href="#demo"]').click()
  await p.locator('[data-do=field]').focus()
  await p.keyboard.press('Enter')
  await screen('plan')
  await click('field-accept')
  await screen('consent')
  await p.keyboard.press('Escape')
  assert.equal((await api('runs')).length, 0)
  await click('field-accept')
  await p.check('#consent')
  const post = p.waitForRequest((r) => r.url() === origin + '/api/run')
  const begin = performance.now()
  await click('publish-confirm')
  const sent = (await post).postDataJSON()
  const result = await check()
  report.webMs = Math.round(performance.now() - begin)
  const id = result.record.id
  assert.equal(result.story.decision.artifact.count, 144)
  assert.deepEqual(result.story.decision.artifact.city.profile.pattern, [1, 1])
  assert.equal(result.story.decision.artifact.city.profile.stable, 13)
  assert.equal(await p.locator('.ride-clock + svg polyline').count(), 2)
  assert.equal((await api('run', sent)).id, id)
  assert.equal((await api('runs')).length, 1)
  await p.reload()
  assert.equal((await check()).sha256, result.sha256)
  await screen('finding')
  await p.locator('.logo').click()
  await p.locator('a[href="#demo"]').click()
  await p.locator('#demo-actions [data-do="open:' + id + '"]').click()
  assert.equal((await check()).sha256, result.sha256)
  await p.setViewportSize({ width: 390, height: 844 })
  await screen('phone-finding')
  await click('switch-hours')
  assert.match(await p.locator('#what-if').textContent(), /-9865/)
  await click('switch-hours')
  assert.equal((await check()).sha256, result.sha256)
  await click('carry')
  const saved = await file('portable', 'Seoul.openexplora')
  await click('close')
  await file('html', 'Seoul.html')
  const bundle = await file('bundle', 'evidence.zip')
  const checkDir = join(dir, 'independent')
  execFileSync('ditto', ['-x', '-k', bundle, checkDir])
  report.reproduction = execFileSync(
    process.execPath,
    ['--permission', '--allow-fs-read=.', 'verify.mjs'],
    { cwd: checkDir, encoding: 'utf8' },
  ).trim()
  const cookies = await ctx.cookies()
  await ctx.tracing.stop({ path: join(out, 'trace-web.zip') })
  await ctx.close()
  ctx = null
  await page(seed, 390)
  await screen('phone')
  await checkStudioNavigation()
  await assert.rejects(api('withdraw', { id }))
  await api('report', { id })
  await stop()
  await start(true)
  await screen('mac')
  await checkStudioNavigation()
  await p.locator('a[href="#demo"]').click()
  await click('demo-compare')
  await screen('mac-demo')
  await click('field')
  await p.waitForSelector('#hour-question')
  await click('field-back')
  await p.locator('.han a[href="#home"]').click()
  assert.equal((await api('runs')).length, 0)
  const body = JSON.parse(readFileSync(saved))
  assert.equal(verify(body).verified, 4)
  await assert.rejects(api('import', { ...body, sha256: 'corrupt' }))
  const imported = await open(saved)
  assert.equal(imported.record.parent, id)
  assert.equal(imported.record.imported.revision, result.record.revision)
  assert.deepEqual(imported.record.steps, result.record.steps)
  assert.equal((await api('import', body)).id, imported.record.id)
  assert.equal((await api('continuity')).directives.length, 0)
  await screen('import')
  await click('november')
  await p.locator('[value=keep]+span').click()
  await screen('followup')
  const t = performance.now()
  await click('field-accept')
  await p.waitForURL((u) => u.hash.startsWith('#run/') && !u.hash.includes(imported.record.id))
  const next = await check()
  report.privateMs = Math.round(performance.now() - t)
  assert.equal(next.story.decision.artifact.transfer, false)
  assert.equal(next.story.decision.artifact.city.repeats, true)
  assert.equal(next.record.parent, imported.record.id)
  writeFileSync(join(out, 'November.json'), JSON.stringify(next))
  await screen('november')
  await click('correct-hours')
  const edit = p.locator('#correction')
  const original = await edit.inputValue()
  await edit.fill(original.replace(/,\d+,Yes/, ',1,Yes'))
  // Capture a reviewed amendment, then deliver it only after the window closes.
  const change = p.waitForRequest((r) => r.url() === origin + '/api/run')
  await p.route('**/api/run', (route) => route.abort(), { times: 1 })
  await click('apply-hours')
  const amendment = (await change).postDataJSON()
  await p.close()
  assert.equal(ctx.pages().length, 0)
  assert.equal((await api('continuity')).directives[0].revision, 1)
  await api('run', amendment)
  await ctx.tracing.stop({ path: join(out, 'trace-local.zip') })
  await ctx.close()
  ctx = null
  let d
  for (let i = 0; i < 100; i++) {
    d = (await (await fetch(origin + '/api/continuity')).json()).directives[0]
    if (d?.revision === 2) break
    await sleep(120)
  }
  assert.equal(d.revision, 2)
  await stop()
  await start(true)
  await p.waitForSelector('.visit')
  await screen('return')
  await click('open:' + d.current)
  const revision = await check()
  assert.equal(revision.record.series.number, 2)
  verify(revision)
  await click('compare-hours')
  await screen('changes')
  await click('close')
  assert.equal((await api('runs/' + next.record.id)).pkg.sha256, next.sha256)
  await api('directive', { id: d.current, action: 'pause' })
  await api('directive', { id: d.current, action: 'stop' })
  assert.equal((await api('continuity')).directives[0].state, 'stopped')
  await api('run', {
    question: marker,
    plan: result.record.plan,
    sources: [{ ...result.record.sources[0], label: marker, locator: marker }],
  })
  assert.ok(!JSON.stringify((await api('runs/' + d.current)).pkg).includes(marker))
  await stop()
  await start(true, 'B')
  assert.equal((await api('runs')).length, 0)
  const second = await open(saved)
  assert.equal(second.story.title, result.story.title)
  await click('november')
  await p.locator('[value=morning]+span').click()
  await click('field-accept')
  await p.waitForURL((u) => !u.hash.includes(second.record.id))
  assert.equal((await check()).story.decision.artifact.count, 12)
  await stop()
  await start(false)
  await ctx.addCookies(cookies)
  assert.equal((await api('runs/' + id)).pkg.sha256, result.sha256)
  assert.ok(!JSON.stringify(await api('runs')).includes(marker))
  await api('withdraw', { id })
  await assert.rejects(api('runs/' + id))
  assert.equal((await api('runs')).length, 0)
  await assert.rejects(api('run', sent))
  report.withdrawn = true
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.leaks, [])
  assert.ok(Object.values(report.screens).every((x) => x.over <= 1 && !x.violations.length))
  report.journeyComplete = true
  assert.ok(!report.slowStarts, 'Startup deadline missed. Full diagnostic journey retained.')
  report.pass = true
} finally {
  writeFileSync(join(out, 'journey.json'), JSON.stringify(report, null, 2))
  await stop()
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
