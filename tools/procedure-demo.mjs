// Capture the real browser flows from a completely empty store.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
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
  await page.screenshot({ path: 'docs/renders/procedure/' + name + '.png' })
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
const question =
  'I run a small print shop. Would grouping jobs by paper help us meet more pickup deadlines? If there is a better order, give me one. Meeting deadlines matters most. If two schedules meet the same number, finish the whole batch as early as possible.'
const csv = 'Job,Paper,Minutes,Due\nA,X,3,15\nB,Y,4,15\nC,X,6,36\nD,Y,6,35\nE,X,6,30'
const note =
  'One printer handles one job at a time without interruption. All jobs are ready at opening. Times are in minutes from opening. The first paper load is free. Switching paper takes three minutes. Finishing exactly at the deadline counts. Current practice is the listed order.'
async function attach(q, files) {
  await page.goto(origin)
  await page.fill('#question', q)
  await click('attach')
  const prompt = page.waitForEvent('filechooser')
  await click('files')
  await (
    await prompt
  ).setFiles(
    files.map((text, i) => ({
      name: i ? 'context.txt' : 'observations.csv',
      mimeType: i ? 'text/plain' : 'text/csv',
      buffer: Buffer.from(text),
    })),
  )
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#chips button').length === 2 &&
      document.querySelector('#chips').innerText.split('Ready').length === 3,
  )
  await page.locator('#question').press('Control+Enter')
  await page.waitForSelector('#directive')
}
async function run(name, download = false) {
  if (await page.locator('#glimmer').count()) await page.uncheck('#glimmer')
  await click('run')
  await page.waitForSelector('.story.procedure')
  const { pkg } = await read('runs/' + page.url().split('/').at(-1))
  verify(pkg)
  await screen(name)
  if (!download) return pkg
  await click('outputs')
  const dl = page.waitForEvent('download')
  await click('bundle')
  const path = 'examples/procedure-' + name + '.zip'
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
  await attach(question, [csv, note])
  await screen('review')
  const original = await run('order', true)
  assert.equal(original.story.decision.artifact.options[2].late, 0)
  await screen('phone', 390)
  await page.setViewportSize({ width: 1440, height: 960 })
  await click('fork')
  await page.locator('[name=priority][value=elapsed]').check()
  const revised = await run('priority')
  assert.equal(revised.story.decision.artifact.options[2].elapsed, 28)
  await attach(
    'Our changeover time varies. When does your advice stop working? From zero through nine whole minutes.',
    [csv, note],
  )
  await run('range', true)
  await attach('Can you recover the formula for Score?', [
    'Key,A,B,C,Score\na,9,3,1,26\nb,7,2,5,9\nc,3,8,2,22\nd,6,4,7,17\ne,10,2,3,17\nf,5,4,8,12',
    'Measurements are dimensionless.',
  ])
  await run('rule', true)
  await attach('Is the paired change robust to a single observation?', [
    'Tag,Before (lx),After (lx)\nx,3,5\ny,7,9\nz,12,7',
    'Three paired readings.',
  ])
  await run('pairs', true)
  assert.deepEqual(errors, [])
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(0, 540))
  throw e
} finally {
  await browser.close()
  server.kill()
  rmSync(folder, { recursive: true, force: true })
}
