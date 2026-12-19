// Real PDF.js extraction and interrupted-upload tests in a disposable Studio.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { contextFor } from '../../engine/context.mjs'
const dir = mkdtempSync(join(tmpdir(), 'oe-pdf-')),
  port = 48400 + Math.floor(Math.random() * 140),
  url = 'http://127.0.0.1:' + port
const server = spawn(process.execPath, ['server.mjs'], {
  env: { OE_DATA: dir, PORT: port, HOME: dir },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const quit = once(server, 'exit')
let browser
try {
  await Promise.race([
    once(server.stdout, 'data'),
    quit.then(() => {
      throw Error('Service did not start')
    }),
  ])
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage()
  p.setDefaultTimeout(9000)

  await p.setContent(
    Array.from(
      { length: 13 },
      (_, i) =>
        '<p style="break-before:page">' +
        (i === 0
          ? 'Gauge T46 readings in mm.'
          : i === 12
            ? 'Amendment. Probe disconnected after 2020. Exclude the damaged readings.'
            : 'Calibration log.') +
        '</p>',
    ).join(''),
  )
  const buffer = await p.pdf()
  await p.goto(url)
  const click = (k) =>
    p
      .locator('[data-do="' + k + '"]:visible')
      .first()
      .click()
  await click('attach')
  const picker = p.waitForEvent('filechooser')
  await click('files')
  await (await picker).setFiles({ name: 'calibration.pdf', mimeType: 'application/pdf', buffer })
  const text = await p.inputValue('#extract')

  assert.match(text, /\[p\. 13\] Amendment/)
  const packed = contextFor(
    { question: 'Check this gauge', sources: [{ text, locator: 'Pages 1–13', label: 'Gauge' }] },
    [0],
  )
  assert.match(packed.instruction, /Probe disconnected after 2020/)
  const result = await p.evaluate(async () => {
    const { extract } = await import('/intake.js')
    const outcomes = []
    for (const fake of [
      new File(['q'.repeat(30001)], 'big.txt'),
      {
        name: 'broken.txt',
        size: 123,
        type: 'text/plain',
        text: async () => {
          throw Error('Read interrupted')
        },
      },
    ]) {
      const s = { text: '' }
      try {
        await extract(fake, s)
      } catch (e) {
        outcomes.push({ message: e.message, bytes: s.text.length })
      }
    }
    return outcomes
  })
  assert.equal(result.length, 2)
  assert.ok(result.every((x) => !x.bytes))
  console.log({ pages: 13, amendment: true, exceptions: result })
} finally {
  await browser?.close()
  server.kill()
  await quit
  rmSync(dir, { recursive: true, force: true })
}
