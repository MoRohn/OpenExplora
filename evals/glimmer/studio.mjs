import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const out = process.argv[2],
  kind = process.argv[3],
  dir = mkdtempSync(join(tmpdir(), 'glimmer-ui-'))
const port = 49600 + Math.floor(Math.random() * 300),
  url = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, ['server.mjs', ...(kind === 'public' ? ['--public'] : [])], {
  env: { ...process.env, OE_DATA: dir, PORT: port },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const quit = once(child, 'exit')
let browser
try {
  await Promise.race([
    once(child.stdout, 'data'),
    quit.then(() => {
      throw Error('Failed to start')
    }),
  ])
  browser = await chromium.launch({ channel: 'chrome' })
  const context = await browser.newContext({ viewport: { width: 1170, height: 870 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await context.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(url + '/')
      ? route.continue()
      : route.abort(),
  )
  page.setDefaultTimeout(6000)
  const click = (key) =>
    page
      .locator('[data-do="' + key + '"]:visible')
      .first()
      .click()
  await page.goto(url)
  await page.waitForSelector('#question')
  if (kind === 'public') {
    await click('settings')
    assert.equal(
      await page.locator('dialog .model-credit,dialog [data-do=install],#glimmer').count(),
      0,
    )
    console.log('No public controls')
  } else {
    await click('settings')
    await page.waitForSelector('dialog[open]')
    const photo = async (name) => page.screenshot({ path: join(out, kind + '-' + name + '.png') })
    await photo('settings')
    if (kind !== 'before') {
      assert.equal(await page.locator('dialog .model-credit').count(), 1)
      await page.locator('dialog .model-terms summary').click()
      await photo('terms')
      const audit = await new AxeBuilder({ page })
        .include('dialog')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      assert.deepEqual(
        audit.violations.map((x) => [x.id, x.nodes[0].target]),
        [],
      )
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  child.kill()
  await quit
  rmSync(dir, { recursive: true, force: true })
}
