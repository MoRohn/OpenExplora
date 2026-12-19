// Isolated Studio path. Every source and image is a synthetic control.
import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { verify } from '../../engine/record.mjs'
import { roleOf, traceOf } from '../../web/provenance.js'
import { cases, controls } from './locked.mjs'
const dir = mkdtempSync(join(tmpdir(), 'oe-measure-')),
  out = process.argv[2]
const port = 48700 + Math.floor(Math.random() * 280),
  url = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, PORT: port, OE_DATA: dir },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const quit = once(server, 'exit')
const states = {}
const call = async (path, obj) => {
  const res = await fetch(
    url + '/api/' + path,
    obj
      ? {
          method: 'POST',
          headers: { Origin: url, 'X-OpenExplora': '1' },
          body: JSON.stringify(obj),
        }
      : {},
  )
  if (!res.ok) throw Error((await res.json()).error)
  return res.json()
}
let browser
try {
  await Promise.race([
    once(server.stdout, 'data'),
    quit.then(() => {
      throw Error('No service')
    }),
  ])
  if (!(await call('info')).model?.installed)
    throw Error('Requires a disposable environment with the pinned model')
  await call('learning', { action: 'base' })
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1280, height: 910 } })
  await context.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(url + '/')
      ? r.continue()
      : r.abort(),
  )
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const click = (k) =>
    page
      .locator('[data-do="' + k + '"]:visible')
      .first()
      .click()
  const snapshot = (name) => page.screenshot({ path: join(out, name + '.png') })
  const begin = async (name) => {
    const [, q, sources] = cases.find((x) => x[0] === name)
    await page.goto(url)
    await page.fill('#question', q)
    for (const s of sources) {
      await click('attach')
      await click('paste')
      await page.fill('#label', s.label)
      await page.fill('#extract', s.text)
      await page.locator('dialog [data-do^="save:"]').click()
    }
    await click('explore')
    await page.waitForSelector('#directive')
  }
  const run = async (key, cancel = false) => {
    const start = performance.now()
    const response = page.waitForResponse(url + '/api/run', { timeout: 100000 })
    await click('run')
    if (cancel) {
      await page.waitForSelector('#cancel-review')
      await sleep(250)
      await click('cancel-review')
    }
    const t = performance.now()
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(true))))
    const frame = performance.now() - t
    const res = await response
    if (!res.ok()) throw Error(await res.text())
    const { id } = await res.json()
    await page.waitForSelector('.story', { timeout: 12000 })
    const ms = performance.now() - start
    const { pkg } = await call('runs/' + id)
    const check = performance.now()
    verify(pkg)
    const validated = await call('verify', { id })
    const validationMs = performance.now() - check
    const r = pkg.record
    states[key] = {
      ms,
      frame,
      validationMs,
      validated,
      method: r.plan.method,
      trace: traceOf(r),
      role: roleOf(r),
      independent: r.steps.map((s) => s.usage?.wallMs),
    }
    assert.equal(r.model?.instruction, undefined)
    writeFileSync(join(out, 'journey.json'), JSON.stringify(states, null, 2))
    console.log(key, Math.round(ms), states[key].role)
    return pkg
  }
  await begin('thermometry')
  const pkg = await run('corrected')
  assert.equal(pkg.record.model?.reading?.value, '-0.27')
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await snapshot('finding')
  await page
    .getByText(/^Review method/)
    .first()
    .click()
  await snapshot('checked')
  await click('outputs')
  const pending = page.waitForEvent('download')
  const t = performance.now()
  await click('bundle')
  const file = join(dir, 'record.zip')
  await (await pending).saveAs(file)
  states.corrected.exportMs = performance.now() - t
  execFileSync('unzip', ['-q', file, '-d', join(dir, 'offline')])
  execFileSync(process.execPath, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
    cwd: join(dir, 'offline'),
  })
  await page.keyboard.press('Escape')
  const text = execFileSync('unzip', ['-p', file, 'finding.md'], { encoding: 'utf8' })
  assert.ok(text.includes('Meta’s Muse Glimmer') && text.includes('-0.27'))
  const { id } = await call('import', pkg)
  const imported = (await call('runs/' + id)).pkg
  verify(imported)
  assert.ok(roleOf(imported.record).includes(pkg.record.id))
  const next = await call('import', imported)
  const again = (await call('runs/' + next.id)).pkg
  verify(again)
  assert.ok(roleOf(again.record).includes(pkg.record.id))
  assert.equal(traceOf(again.record).outcome, 'reused')
  await begin('storage')
  await page.uncheck('#glimmer')
  assert.equal((await run('unchecked')).record.model, null)
  await page.goto(url)
  await page.fill('#question', controls.simple)
  await click('explore')
  assert.equal(await page.locator('#glimmer').count(), 0)
  assert.equal((await run('deterministic')).record.model, null)
  await page.goto(url)
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 384
    const c = canvas.getContext('2d')
    c.fillStyle = 'white'
    c.fillRect(0, 0, 384, 384)
    c.fillStyle = '#a70000'
    c.fillRect(62, 133, 54, 200)
    c.fillStyle = '#000080'
    c.fillRect(268, 90, 54, 243)
    return canvas.toDataURL().split(',')[1]
  })
  await click('attach')
  const filePrompt = page.waitForEvent('filechooser')
  await click('plot')
  await (
    await filePrompt
  ).setFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
  await page.waitForSelector('#chips button')
  await click('explore')
  await page.check('#color-review')
  const plot = await run('colour')
  assert.equal(plot.record.steps.at(-1).artifact.choice, 'B')
  assert.equal(plot.record.model.usage.metrics[0].width, 384)
  assert.ok(!JSON.stringify(plot).includes(image))
  await begin('storage')
  assert.equal((await run('cancelled', true)).record.model.reason, 'cancelled')
  await begin('storage')
  assert.ok((await run('restart')).record.model.reading)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.kill()
  await quit
  rmSync(dir, { recursive: true, force: true })
}
