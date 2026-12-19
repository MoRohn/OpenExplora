import { webkit } from 'playwright'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const [root, editions, out] = process.argv.slice(2).map((x) => resolve(x))
mkdirSync(out, { recursive: true })
const data = {}
const port = 48000 + Math.floor(Math.random() * 1700)
const origin = 'http://127.0.0.1:' + port
const proc = spawn(process.execPath, ['--max-old-space-size=128', 'server.mjs', '--public'], {
  cwd: root,
  env: { PORT: String(port), OE_MAC_EDITIONS: editions, OE_DATA: out, HOME: out },
})
const stop = once(proc, 'exit')
let browser
try {
  await Promise.race([
    once(proc.stdout, 'data'),
    stop.then(() => {
      throw Error('Service failed to start')
    }),
  ])
  const info = await (await fetch(origin + '/api/info')).json()
  assert.equal(info.editions.length, 2)
  data.editions = info.editions
  const driver = 'http://127.0.0.1:' + (port + 1)
  if (!(await fetch(driver + '/status').catch(() => null))) {
    const safari = spawn('/usr/bin/safaridriver', ['-p', String(port + 1)])
    safari.stderr.on('data', (b) => console.log(String(b).slice(0, 240)))
    const end = once(safari, 'exit')
    let id
    try {
      await sleep(1300)
      if (safari.exitCode !== null) throw Error('Remote automation unavailable')
      const issue = async (path, body) => {
        const r = await fetch(driver + '/session' + (id ? '/' + id : '') + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(6000),
        })
        const { value } = await r.json()
        if (!r.ok) throw Error(value.message)
        return value
      }
      id = (await issue('', { capabilities: { alwaysMatch: { browserName: 'safari' } } })).sessionId
      await issue('/url', { url: origin })
      await sleep(950)
      data.safari = await issue('/execute/sync', {
        script: 'return document.body.innerText.slice(0,230)',
        args: [],
      })
    } catch (e) {
      data.safariError = e.message
    } finally {
      if (id) await fetch(driver + '/session/' + id, { method: 'DELETE' }).catch(() => {})
      safari.kill()
      await end
    }
  }
  try {
    browser = await webkit.launch()
    const p = await browser.newPage({
      reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 },
    })
    await p.goto(origin)
    const click = (k) =>
      p
        .locator('[data-do="' + k + '"]')
        .first()
        .click({ timeout: 5500 })
    await click('mac')
    data.links = await p.locator('a[download]').evaluateAll((xs) => xs.map((x) => x.pathname))
    assert.deepEqual(data.links.sort(), info.editions.map((x) => x.path).sort())
    await p.keyboard.press('Escape')
    await p.locator('a[href="#demo"]').click()
    await click('demo-compare')
    assert.match(await p.locator('#demo-result').innerText(), /rose 11.9%/)
    await click('field')
    await click('field-accept')
    await p.check('#consent')
    await click('publish-confirm')
    await p.waitForSelector('.story.coverage', { timeout: 9000 })
    data.overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await p.screenshot({ path: join(out, 'webkit.png') })
    assert.ok(data.overflow <= 1)
    data.webkit = true
  } catch (e) {
    data.webkitError = e.message
    process.exitCode = 1
  } finally {
    await browser?.close()
  }
  for (const item of info.editions) {
    const url = origin + item.path,
      digest = createHash('sha256')
    const head = await fetch(url, { method: 'HEAD' })
    assert.equal(+head.headers.get('content-length'), item.bytes)
    const lost = await fetch(url)
    await lost.body.cancel()
    let n = 0
    for (const range of ['bytes=0-1048575', 'bytes=1048576-']) {
      const res = await fetch(url, { headers: { Range: range } })
      assert.equal(res.status, 206)
      for await (const chunk of res.body) {
        digest.update(chunk)
        n += chunk.length
      }
    }
    assert.equal(n, item.bytes)
    item.received = digest.digest('hex')
    assert.equal(item.received, item.sha256)
    assert.equal((await fetch(url, { headers: { Range: 'bytes=' + n + '-' } })).status, 416)
    console.log(item.title, n)
  }
  data.download = true
} finally {
  proc.kill()
  await stop
  writeFileSync(join(out, 'surface.json'), JSON.stringify(data, null, 2))
}
