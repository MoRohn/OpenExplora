// Capture the real browser flows from a completely empty store.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
import { stages } from '../web/continuous-fixtures.js'
import { infer } from '../web/plans.js'
import { setTimeout as wait } from 'node:timers/promises'
async function closedBrowser() {
  const get = async (path) => (await fetch(origin + '/api/' + path)).json()
  let first
  for (const [i, revision] of [
    [0, 1],
    [1, 2],
    [2, 3],
    [2, 3],
    [1, 3],
  ]) {
    const x = stages[i]
    const response = await fetch(origin + '/api/run', {
      method: 'POST',
      headers: { origin, 'x-openexplora': '1', 'content-type': 'application/json' },
      body: JSON.stringify({
        ...x,
        plan: { ...infer(x.question, x.sources), mode: i ? 'once' : 'keep' },
      }),
    })
    assert(response.ok, await response.clone().text())
    const { id } = await response.json()
    first ??= id
    for (let t = 0; t < 100; t++) {
      const state = (await get('runs/' + first)).standing
      const input = await get('runs/' + id)
      if (input.pkg?.record.status === 'complete' && state?.revision === revision) {
        const { pkg } = await get('runs/' + state.current)
        verify(pkg)
        console.log('Browser closed', revision, pkg.story.title)
        if (revision === 3) assert.equal(pkg.record.assembly.delta, 1.75)
        break
      }
      await wait(120)
      assert(t < 99, 'Waiting for revision ' + revision)
    }
  }
  await wait(500)
  const { standing } = await get('runs/' + first)
  assert.equal(standing.revision, 3)
  assert.equal(standing.history.length, 3)
}
const folder = mkdtempSync(tmpdir() + '/mission-')
const port = 47000 + Math.floor(Math.random() * 700)
const origin = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, ['server.mjs'], {
  cwd: process.env.APP_RESOURCES || process.cwd(),
  env: { ...process.env, OE_DATA: folder, PORT: port },
})
server.stderr.pipe(process.stderr)
await once(server.stdout, 'data')
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  reducedMotion: 'reduce',
})
const page = await ctx.newPage()
page.setDefaultTimeout(11000)
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
const click = (key) =>
  page
    .locator('[data-do="' + key + '"]:visible')
    .first()
    .click()
const read = async (endpoint) => (await page.request.get(origin + '/api/' + endpoint)).json()
const screen = async (name, width = 1440) => {
  await page.setViewportSize({ width, height: 960 })
  await page.evaluate(async () => {
    window.scrollTo(0, 0)
    await document.fonts.ready
  })
  await page.mouse.move(1, 1)
  await page.screenshot({ path: 'docs/renders/mission/' + name + '.png' })
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  assert.deepEqual(
    axe.violations.map((x) => [x.id, x.nodes[0].target]),
    [],
  )
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
    name,
  )
  console.log(name, 'checked')
}
async function review(i) {
  await page.goto(origin)
  await page.waitForSelector('#question')
  if (typeof i === 'number') {
    await click('all')
    await page.locator('dialog [data-do="sample:' + i + '"]').click()
  } else await page.fill('#question', i)
  await page.locator('#question').press('Control+Enter')
  await page.waitForSelector('#directive')
}
async function run(name) {
  if (await page.locator('#glimmer').count()) await page.uncheck('#glimmer')
  await click('run')
  await page.waitForSelector('.story')
  const { pkg } = await read('runs/' + page.url().split('/').at(-1))
  verify(pkg)
  console.log(pkg.story.title)
  if (!name) return pkg
  await screen(name)
  await click('outputs')
  const dl = page.waitForEvent('download')
  await click('bundle')
  const path = 'examples/mission-' + name + '.zip'
  await (await dl).saveAs(path)
  await page.keyboard.press('Escape')
  const cwd = folder + '/' + name
  mkdirSync(cwd)
  execFileSync('unzip', ['-q', path, '-d', cwd])
  console.log(
    execFileSync(process.execPath, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
      cwd,
      encoding: 'utf8',
    }).trim(),
  )
  return pkg
}
try {
  await page.goto(origin)
  await page.waitForSelector('#question')
  await screen('studio')
  await screen('studio-mobile', 390)
  await screen('studio-zoom', 720)
  await page.setViewportSize({ width: 1440, height: 960 })
  await review(15)
  await screen('review')
  const free = await run('packing')
  await screen('packing-mobile', 390)
  await screen('packing-zoom', 720)
  await page.setViewportSize({ width: 1440, height: 960 })
  await click('fork')
  await page.locator('[name=required][value=yes]').check()
  const cap = await run('handling')
  assert.equal(cap.record.parent, free.record.id)
  assert.equal(cap.record.problem.required, true)
  await review(
    'My monitor runs for six minutes with ten readings per minute. How can it catch more brief events without taking more readings?',
  )
  await run('timing')
  await review(5)
  await run('retrieval')
  await review(3)
  await run('science')
  await review(17)
  const before = await run()
  await review(18)
  await run()
  await page.waitForFunction(async () =>
    (await (await fetch('/api/continuity')).json()).directives.some((x) => x.revision === 2),
  )
  const { standing } = await read('runs/' + before.record.id)
  assert.equal(standing.revision, 2)
  const latest = await read('runs/' + standing.current)
  assert.equal(latest.pkg.record.lineage.report.kind, 'conflict')
  verify(latest.pkg)
  await page.goto(origin)
  await click('library')
  await page.waitForSelector('#continuity .entry')
  await page.locator('#continuity .entry').first().click()
  await page.waitForSelector('.relationships')
  await screen('connections')
  await click('assembly')
  await page.getByText(/Archive references verified/).waitFor()
  assert.deepEqual(errors, [])
  await browser.close()
  await closedBrowser()
} catch (e) {
  if (!page.isClosed()) console.log((await page.locator('body').innerText()).slice(0, 520))
  throw e
} finally {
  await browser.close()
  server.kill()
  rmSync(folder, { recursive: true, force: true })
}
