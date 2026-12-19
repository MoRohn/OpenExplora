// Capture the real browser flows from a completely empty store.
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
const kit =
  process.env.OE_MUSE_HOME || process.env.HOME + '/Library/Application Support/OpenExplora/muse'
const folder = mkdtempSync(tmpdir() + '/mission-')
const port = 47000 + Math.floor(Math.random() * 700)
const origin = 'http://127.0.0.1:' + port
let server
async function start() {
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: process.env.APP_RESOURCES || process.cwd(),
    env: { ...process.env, OE_DATA: folder, PORT: port, OE_MUSE_HOME: kit },
  })
  server.stderr.pipe(process.stderr)
  await once(server.stdout, 'data')
}
await start()
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  reducedMotion: 'reduce',
})
const page = await ctx.newPage()
page.setDefaultTimeout(95000)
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
  await page.screenshot({ path: 'docs/renders/learning/' + name + '.png' })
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
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function option(action) {
  await page.keyboard.press('Escape')
  await click('settings')
  await click('learning')
  const refreshed = page.waitForResponse((r) => r.url() === origin + '/api/info')
  const actionResponse = page.waitForResponse((r) => r.url() === origin + '/api/learning')
  await click('learning:' + action)
  assert((await actionResponse).ok())
  await (await refreshed).finished()
  await page.locator('dialog [data-do="close"]').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
}
async function plot(seed, y, name) {
  await page.goto(origin)
  await click('attach')
  const f = page.waitForEvent('filechooser')
  await click('plot')
  const buffer = execFileSync(
    kit + '/env/bin/python',
    [
      '-B',
      '-c',
      "from fixtures import chart;from policy import pixels;import sys;pixels(chart('peaks',int(sys.argv[1]),int(sys.argv[2]))).save(sys.stdout.buffer,format='PNG')",
      String(seed),
      String(y),
    ],
    { cwd: 'learning', env: { ...process.env, HF_HUB_OFFLINE: '1' } },
  )
  await (await f).setFiles({ name: 'crop.png', mimeType: 'image/png', buffer })
  await page.getByText(/Reviewed plot · Ready/).waitFor()
  await click('explore')
  await page.waitForSelector('#directive')
  await click('run')
  await page.waitForSelector('.story.figure')
  const { pkg } = await read('runs/' + page.url().split('/').at(-1))
  verify(pkg)
  const a = pkg.record.steps.at(-1).artifact
  assert.equal(a.choice, 'ABC'[y])
  console.log(name || seed, a.proposal, a.choice, pkg.record.plan.policy?.ms)
  if (name) await screen(name)
  return pkg
}
try {
  await page.goto(origin)
  assert((await read('info')).learning.ready)
  await option('base')
  const base = await plot(6200, 1, 'base')
  assert(base.record.plan.policy)
  await option('trial')
  const trial = await plot(6200, 1, 'trained')
  assert(trial.record.plan.policy)
  await option('measure')
  assert.equal((await read('info')).learning.measurement, 'trial')
  await option('enable')
  await plot(6204, 0)
  await plot(6208, 1)
  await plot(6211, 2)
  const status = async () => (await read('info')).learning
  const startedAt = performance.now()
  const interactive = await page.request.post(origin + '/api/run', {
    headers: { origin, 'x-openexplora': '1' },
    data: {
      question: 'Check an independent field note.',
      sources: [],
      plan: {
        method: 'evidence',
        capacity: 10,
        limit: 10,
        weights: [],
        max: 6,
        group: 2,
        value: 3,
        seconds: 60,
        mode: 'once',
      },
    },
  })
  assert(interactive.ok())
  const quick = (await interactive.json()).id
  for (let i = 0; i < 100; i++) {
    if ((await read('runs/' + quick)).pkg.record.status === 'complete') break
    await wait(20)
  }
  assert.equal((await read('runs/' + quick)).pkg.record.status, 'complete')
  console.log('Foreground under training', Math.round(performance.now() - startedAt))
  if ((await status()).last?.state === 'running') {
    await option('pause')
    await option('enable')
  }

  console.log('window', (await status()).counts)
  for (let i = 0; i < 600; i++) {
    if (['failed', 'quarantined'].includes((await status()).last?.state)) break
    await wait(150)
  }
  const s = await status()
  console.log('outcome', JSON.stringify(s.last))
  assert.equal(s.last?.state, 'quarantined')
  await page.keyboard.press('Escape')
  await click('settings')
  await click('learning')
  await page.getByText('Private plot trial').waitFor()
  await screen('ledger')
  await page.keyboard.press('Escape')
  server.kill()
  await once(server, 'exit')
  await start()
  const unseen = await plot(6223, 1, 'restart')
  assert.equal(unseen.record.plan.policy.version, trial.record.plan.policy.version)
  await option('rollback')
  assert.equal((await status()).policy, 'baseline')
  await option('pause')
  await option('base')
  await page.goto(origin)
  const video = folder + '/frames.mp4'
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=white:s=128x128:d=2',
    '-vf',
    "drawbox=x=36:y=72:w=22:h=24:color=black:t=fill:enable='lt(t,1)',drawbox=x=36:y=12:w=22:h=24:color=black:t=fill:enable='gte(t,1)'",
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    video,
  ])
  await click('attach')
  const prompt = page.waitForEvent('filechooser')
  await click('plot')
  await (await prompt).setFiles(video)
  await click('sampleFrames')
  await page.getByText(/Reviewed plot · Ready/).waitFor()
  await click('explore')
  await click('run')
  await page.waitForSelector('.story.figure')
  const frames = await read('runs/' + page.url().split('/').at(-1))
  verify(frames.pkg)
  assert.deepEqual(frames.pkg.record.steps.at(-1).artifact.rows, [72, 12])
  assert.equal(frames.pkg.record.steps.at(-1).artifact.choice, 'B')
  assert.equal(frames.pkg.record.plan.policy.base, base.record.plan.policy.base)
  console.log('Two frames verified')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(0, 640))
  throw e
} finally {
  await browser.close()
  server.kill()
  rmSync(folder, { recursive: true, force: true })
}
