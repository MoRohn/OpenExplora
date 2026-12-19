// Disposable loopback service, isolated from the Mac and public archives.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, cpSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { verify } from '../engine/record.mjs'
const folder = mkdtempSync(join(tmpdir(), 'oe-browser-'))
const port = 48000 + Math.floor(Math.random() * 1200)
const origin = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 930 },
  reducedMotion: 'reduce',
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(14000)
const click = (id) =>
  page
    .locator('[data-do="' + id + '"]')
    .first()
    .click()
const read = async (endpoint) => (await page.request.get(origin + '/api/' + endpoint)).json()
const run = async (i) => {
  await page.goto(origin)
  await click('all')
  await click('sample:' + i)
  await click('explore')
  if (i === 12) assert.equal(await page.locator('[name=depth]:checked').inputValue(), 'ongoing')
  await click('run')
  await page.waitForSelector('.story')
  const id = page.url().split('/').at(-1)
  const { pkg } = await read('runs/' + id)
  verify(pkg)
  return id
}
let service
async function open() {
  service = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: port, OE_DATA: folder },
  })
  service.stderr.pipe(process.stderr)
  await once(service.stdout, 'data')
}
async function restart() {
  service.kill()
  await once(service, 'exit')
  await open()
}
async function capture(name, width = 1440) {
  await page.setViewportSize({ width, height: 930 })
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(1, 1)
  await page.screenshot({
    path: 'docs/renders/mission/continuity-' + name + '.png',
    fullPage: width === 390,
  })
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  assert.deepEqual(
    axe.violations.map((x) => [x.id, x.nodes[0].target]),
    [],
  )
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
}
try {
  if (process.env.OE_HISTORY)
    cpSync(process.env.OE_HISTORY, join(folder, 'local'), { recursive: true })
  await open()
  if (!process.env.OE_HISTORY) {
    await run(4)
    await run(6)
  }
  await restart()
  console.log('Starting archive', (await read('continuity')).coverage)
  const id = await run(12)
  const before = await read('runs/' + id)
  assert.equal(before.pkg.record.assembly.methods.length, 2)
  await capture('first')
  for (const [i, revision] of [
    [13, 2],
    [14, 3],
    [14, 3],
    [13, 3],
  ]) {
    await run(i)
    let status
    for (let attempt = 0; attempt < 140; attempt++) {
      status = (await read('runs/' + id)).standing
      if (status.revision === revision) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(status.revision, revision, status.reason)
    if (i === 13 && revision === 2) await restart()
  }
  await page.goto(origin)
  await click('library')
  await page.waitForSelector('#continuity .entry')
  await page.locator('#continuity .entry').first().click()
  await page.waitForSelector('.story.matched')
  const final = await read('runs/' + page.url().split('/').at(-1))
  assert.equal(final.standing.revision, 3)
  assert.equal(final.pkg.record.assembly.delta, 1.75)
  assert.equal(verify(final.pkg).assembly.inputs, 3)
  console.log(
    'Accepted',
    final.standing.history.map((x) => x.revision),
    final.pkg.story.title,
  )
  await capture('return')
  await capture('phone', 390)
  await page.setViewportSize({ width: 1440, height: 920 })
  await click('assembly')
  await page.getByText(/Archive references verified/).waitFor()
  await page.locator('[data-show="1"]').click()
  await page.locator('[data-evidence="assembly"]').first().click()
  await page.waitForSelector('dialog mark')
  await page.keyboard.press('Escape')
  await click('outputs')
  const dl = page.waitForEvent('download')
  await click('bundle')
  await (await dl).saveAs('examples/mission-continuity.zip')
  await page.keyboard.press('Escape')
  const extracted = join(folder, 'extracted')
  mkdirSync(extracted)
  execFileSync('unzip', ['-q', 'examples/mission-continuity.zip', '-d', extracted])
  console.log(
    execFileSync(process.execPath, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
      cwd: extracted,
      encoding: 'utf8',
    }),
  )
  copyFileSync(join(extracted, 'index.html'), 'examples/mission-continuity.html')
  await click('replay')
  await click('next')
  await click('next')
  await page.waitForSelector('.story.matched')
  await page.locator('.return-panel summary').click()
  await click('standing:pause')
  await page.getByText('Standing question · paused').waitFor()
  await page.locator('.return-panel summary').click()
  await click('standing:resume')
  await page.getByText('Standing question · sleeping').waitFor()
  await click('fork')
  await page.waitForSelector('#directive')
  assert.equal(await page.locator('[name=depth]:checked').inputValue(), 'deep')
  assert.deepEqual(errors, [])
  console.log('Desktop, mobile, verification, replay, controls and fork passed.')
} catch (e) {
  console.log((await page.locator('body').innerText()).slice(0, 680))
  throw e
} finally {
  await browser.close()
  service?.kill()
  rmSync(folder, { force: true, recursive: true })
}
