// Launch only a separate signed candidate, with a new disposable profile.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { verify } from '../../engine/record.mjs'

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
import { input, sheet, old, amendment, question } from './history.mjs'
const post = (path, body) =>
  fetch(url + '/api/' + path, {
    method: 'POST',
    headers: { origin: url, 'X-OpenExplora': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
async function run(texts) {
  const res = await post('run', { ...input(texts), auto: true, glimmer: false })
  if (!res.ok) throw Error(await res.text())
  const { id } = await res.json()
  for (let i = 0; i < 100; i++) {
    const { pkg } = await get('runs/' + id)
    if (pkg.record.status === 'complete') {
      verify(pkg)
      return id
    }
    if (pkg.record.reason) throw Error(pkg.record.reason)
    await sleep(150)
  }
  throw Error('Timeout')
}
try {
  await start()
  await post('onboard', {})
  const id = await run([sheet, old])
  await run([amendment])
  for (let i = 0; i < 10; i++) await run(Array(10).fill(old))
  await stop()
  await start()
  browser = await chromium.launch({ channel: 'chrome' })
  context = await browser.newContext({ viewport: { width: 1180, height: 860 } })
  await context.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(url + '/')
      ? r.continue()
      : r.abort(),
  )
  const p = await context.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url + '/#run/' + id)
  const card = p.locator('main .edition-view')
  await card.locator('summary').click()
  assert.match(await card.innerText(), /down 50%/)
  await card.scrollIntoViewIfNeeded()
  await card.screenshot({ path: join(out, 'history.png') })
  const modal = p.locator('dialog[open]')
  await card.locator('[data-do="edition-then"]').click()
  await modal.getByText('Selected evidence').waitFor()
  assert.doesNotMatch(await modal.innerText(), /down 50%.*Selected evidence/)
  assert.match(await modal.locator('.edition-pair section').last().innerText(), /unchanged/)
  await modal.locator('[data-do="edition-now"]').click()
  await modal.getByText('Edition 2', { exact: true }).waitFor()
  await modal
    .locator('li')
    .filter({ hasText: 'Discard provisional observations' })
    .locator('[data-do^="edition-except"]')
    .click()
  await modal.getByText(/temporary exclusion/).waitFor()
  assert.match(await modal.locator('.edition-pair section').last().innerText(), /unchanged/)
  await modal.locator('[data-do="close"]').click()
  await p.goto(url + '/#home')
  await p.locator('#question').fill(question)
  await p.locator('[data-do="archive-search"]').click()
  await modal.getByText('Edition 2', { exact: true }).waitFor()
  await p.setViewportSize({ width: 390, height: 844 })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await modal
    .locator('li')
    .filter({ hasText: 'Discard provisional observations' })
    .locator('[data-do^="edition-read"]')
    .click()
  await modal.getByText(amendment, { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  await browser.close()
  await stop()
  await start(true)
  assert.ok(!(await post('editions', { id })).ok)
  assert.ok(!(await post('editions', { handle: 1 })).ok)
  assert.ok(!(await post('editions', { question })).ok)
  console.log(
    JSON.stringify({
      copies: 100,
      verified: 12,
      reopened: true,
      temporaryExclusion: true,
      history: true,
      privateRoutesDenied: 3,
      errors,
    }),
  )
} finally {
  await browser?.close()
  await stop()
  rmSync(dir, { recursive: true, force: true })
}
