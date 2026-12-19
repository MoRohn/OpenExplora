import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { verify } from '../../engine/record.mjs'
import assert from 'node:assert/strict'
const [cwd, out] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), 'oe-guest-'))
const results = []
let keys
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (let k = 0; !keys || k < keys.length; k += 8) {
    const port = 48000 + Math.floor(Math.random() * 1900),
      origin = 'http://127.0.0.1:' + port
    const server = spawn(process.execPath, ['--max-old-space-size=128', 'server.mjs', '--public'], {
      cwd,
      env: { HOME: dir, OE_DATA: join(dir, '' + k), PORT: String(port) },
    })
    const exit = once(server, 'exit')
    try {
      await Promise.race([
        once(server.stdout, 'data'),
        exit.then(() => {
          throw Error('Cannot start public test')
        }),
      ])
      for (let j = k; j < k + 8 && (!keys || j < keys.length); j++) {
        const p = await browser.newPage()
        p.setDefaultTimeout(7000)
        const click = (x) =>
          p
            .locator('[data-do="' + x + '"]:visible')
            .first()
            .click()
        const row = {}
        try {
          await p.goto(origin)
          await click('ask')
          await click('all')
          keys ??= await p
            .locator('dialog[open] [data-do^="sample:"]')
            .evaluateAll((ns) => ns.map((n) => n.dataset.do))
          assert.ok(keys.length >= 23)
          row.key = keys[j]
          await p.locator('dialog[open] [data-do="' + row.key + '"]').click()
          if (await p.locator('[data-do=explore]:visible').count()) await click('explore')
          await click('preview')
          await p.check('#consent')
          const res = p.waitForResponse(origin + '/api/run')
          await click('publish-confirm')
          const r = await res
          const data = await r.json()
          if (!r.ok()) throw Error(data.error)
          await p.waitForSelector('.story')
          const { pkg } = await (await p.request.get(origin + '/api/runs/' + data.id)).json()
          assert.equal(pkg.record.status, 'complete')
          row.verified = verify(pkg).verified
          row.title = pkg.story.title
          assert.ok((await p.innerText('body')).includes(row.title))
          assert.equal(await p.locator('[data-do=save-draft]').count(), 0)
          row.rendered = true
        } catch (e) {
          row.error = e.message.slice(0, 230)
          process.exitCode = 1
          console.error(row)
        } finally {
          await p.close()
          results.push(row)
          writeFileSync(out, JSON.stringify(results, null, 2))
        }
      }
    } finally {
      server.kill()
      await exit
    }
  }
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
