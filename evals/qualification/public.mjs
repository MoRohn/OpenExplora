import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { input, check } from './classification.mjs'
import { verify } from '../../engine/record.mjs'
import assert from 'node:assert/strict'
const [cwd, out, uat] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'oe-guest-'))
const port = 48000 + Math.floor(Math.random() * 1900),
  origin = 'http://127.0.0.1:' + port
const browser = await chromium.launch({ channel: 'chrome' })
const server = spawn(process.execPath, ['--max-old-space-size=128', 'server.mjs', '--public'], {
  cwd,
  env: { HOME: dir, OE_DATA: dir, PORT: String(port) },
})
const exit = once(server, 'exit')
const results = {}
try {
  await Promise.race([
    once(server.stdout, 'data'),
    exit.then(() => {
      throw Error('Failed to boot')
    }),
  ])
  for (const name of ['iris', 'wine']) {
    const ctx = await browser.newContext()
    const first = await ctx.newPage(),
      second = await ctx.newPage()
    await first.goto(origin)
    await second.goto(origin)
    const api = (page, x) =>
      page.evaluate(async (x) => {
        const r = await fetch('/api/run', {
          method: 'POST',
          headers: { 'X-OpenExplora': '1' },
          body: JSON.stringify(x),
        })
        return { status: r.status, ...(await r.json()) }
      }, x)
    const d = { ...input(uat, name), retention: 'inactive-90d', consent: true, ticket: crypto.randomUUID() }
    const denied = structuredClone(d)
    denied.sources[0].locator = 'https://invalid.example/unsafe'
    assert.equal((await api(first, denied)).status, 400)
    const [a, b] = await Promise.all([api(first, d), api(second, d)])
    assert.ok(a.id && a.id === b.id, JSON.stringify([a, b]))
    assert.ok((await api(second, { ...d, ticket: crypto.randomUUID() })).error)
    await second.goto(origin + '/#run/' + a.id)
    await second.waitForSelector('.story.classifier', { timeout: 10000 })
    const { pkg } = await (await second.request.get(origin + '/api/runs/' + a.id)).json()
    verify(pkg)
    results[name] = { ...check(uat, name, pkg, out), id: a.id, duplicate: b.id }
    await ctx.close()
  }
  assert.equal((await (await fetch(origin + '/api/runs')).json()).length, 2)
  results.pass = true
} finally {
  writeFileSync(join(out, 'web-classifier.json'), JSON.stringify(results, null, 2))
  server.kill()
  await exit
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
