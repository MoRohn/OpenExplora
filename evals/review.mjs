// Browser acceptance with a disposable library. Optional argument saves local previews.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
import { samples } from '../web/plans.js'
const out = process.argv[2],
  dir = mkdtempSync(join(tmpdir(), 'oe-review-'))
const port = 49000 + Math.floor(Math.random() * 1000),
  url = 'http://127.0.0.1:' + port
const service = spawn(process.execPath, ['server.mjs'], {
  env: {
    ...process.env,
    PORT: port,
    OE_DATA: dir,
    OE_MUSE_HOME: process.env.OE_MUSE_HOME || join(dir, 'missing'),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const closed = once(service, 'exit')
let browser
try {
  await Promise.race([
    once(service.stdout, 'data'),
    closed.then(() => {
      throw Error('Service exited')
    }),
  ])
  browser = await chromium.launch({ channel: 'chrome' })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) errors.push(r.url() + ' ' + r.status())
  })
  const input = page.locator('#directive')
  const tip = page.locator('#route-tip')
  const depth = page.locator('[name=depth]:checked')
  const click = (id) =>
    page
      .locator('[data-do="' + id + '"]')
      .first()
      .click()
  const choose = (id) => page.locator('[name=depth][value="' + id + '"]').check()
  const capture = async (name, width, height) => {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    await page.mouse.move(1, 1)
    if (out) await page.screenshot({ path: join(out, name + '.png'), fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    assert.ok(await input.evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    assert.deepEqual(
      axe.violations.map((x) => [x.id, x.nodes[0].target]),
      [],
    )
  }
  await page.goto(url)
  await page.fill('#question', samples[5].question)
  await page.locator('#question').press('Control+Enter')
  await input.waitFor()
  assert.equal(
    await page
      .locator('main select,main input[type=number],#method,#mode,#seconds,[data-do=suggest]')
      .count(),
    0,
  )
  assert.equal(await depth.inputValue(), 'deep')
  assert.match(await tip.textContent(), /citations/)
  await capture('review', 1280, 800)
  await capture('mobile', 390, 844)
  await capture('small', 320, 720)
  await page.setViewportSize({ width: 1024, height: 768 })
  await choose('focused')
  await depth.press('ArrowRight')
  assert.equal(await depth.inputValue(), 'deep')
  await choose('ongoing')
  await input.fill(samples[0].question)
  assert.match(await tip.textContent(), /boxes/)
  assert.equal(await depth.inputValue(), 'ongoing')
  await input.fill(samples[5].question)
  await choose('focused')
  assert.equal(await page.locator('#glimmer').count(), 0)
  const run = async () => {
    await click('run')
    await page.waitForSelector('.story', { timeout: 90000 })
    const id = page.url().split('/').at(-1)
    const { pkg } = await (await page.request.get(url + '/api/runs/' + id)).json()
    verify(pkg)
    return pkg.record
  }
  const { plan } = await run()
  assert.equal(plan.method, 'retrieval')
  assert.equal(plan.depth, 'focused')
  await page.goto(url)
  await click('all')
  await click('sample:1')
  await click('explore')
  assert.match(await tip.textContent(), /Output/)
  await capture('review-table', 1100, 768)
  if (await page.locator('#glimmer').count()) await page.uncheck('#glimmer')
  const { plan: table } = await run()
  assert.equal(table.method, 'table')
  assert.equal(table.depth, 'deep')
  await page.goto(url)
  await click('all')
  await click('sample:1')
  await click('explore')
  await click('source:0')
  await click('remove:0')
  assert.match(await tip.textContent(), /independent support/)
  if (process.env.OE_TEST_READER === '1') {
    await page.goto(url)
    await click('all')
    await click('sample:1')
    await click('explore')
    await input.fill('Is the roof diary’s account supported by the other source?')
    assert.match(await tip.textContent(), /measurements support/)
    assert.ok(await page.isChecked('#glimmer'))
    const record = await run()
    assert.equal(record.model?.task, 'route')
    assert.equal(record.model.instruction, undefined)
    assert.ok(['table', 'evidence'].includes(record.model.output.method))
    assert.equal(record.model.output.method, record.plan.method)
    console.log('Glimmer routed to', record.plan.method, 'in', record.model.ms, 'ms')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Review verified. Keyboard, re-routing, responsive layout, accessibility and replay passed.',
  )
} finally {
  await browser?.close()
  service.kill()
  await closed
  rmSync(dir, { recursive: true, force: true })
}
