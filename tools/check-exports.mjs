// Only test locally generated archives. Do not run code from a submitted ZIP.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
const base = process.env.OE_URL || 'http://127.0.0.1:4331'
const ids = JSON.parse(readFileSync('.work/after-ids.json'))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [name, id] of Object.entries(ids)) {
    const dir = mkdtempSync('.work/audit-')
    try {
      execFileSync('unzip', ['-q', 'examples/' + name + '.zip', '-d', dir])
      const args = ['--permission', '--allow-fs-read=.', 'verify.mjs']
      console.log(name, execFileSync(process.execPath, args, { cwd: dir, encoding: 'utf8' }).trim())
      const pkg = JSON.parse(readFileSync(dir + '/record.json'))
      verify(pkg)
      const ctx = await browser.newContext({ offline: true, viewport: { width: 390, height: 844 } })
      const page = await ctx.newPage()
      const requests = []
      page.on('request', (r) => {
        if (!r.url().startsWith('file:')) requests.push(r.url())
      })
      await page.goto(pathToFileURL(resolve(dir, 'index.html')).href)
      assert.equal(await page.locator('h1').first().innerText(), pkg.story.title)
      await page.locator('#challenge summary').last().click()
      await page.locator('#challenge details[open] a').click()
      assert.ok(page.url().includes('#e-'))
      assert.deepEqual(requests, [])
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
      await page.goto(pathToFileURL(resolve(dir, 'comparison.svg')).href)
      assert.equal(await page.locator('svg > title').textContent(), pkg.story.title)
      await ctx.close()
      if (name === 'packing') {
        for (const file of ['comparison.svg', 'finding.md'])
          writeFileSync('examples/' + file, readFileSync(dir + '/' + file))
      }
      writeFileSync(dir + '/finding.md', 'Tampered draft')
      const bad = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' })
      assert.notEqual(bad.status, 0)
      assert.match(bad.stderr, /Changed file finding.md/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    if (name === 'retrieval') continue
    const p = await browser.newPage()
    p.setDefaultTimeout(5000)
    await p.goto(base + '/#run/' + id)
    const row = p
      .locator('#challenge details')
      .filter({ hasText: name === 'packing' ? '10 kg · 2 max' : 'Skip 2026-06-06' })
    await row.locator('summary').click()
    await row.locator('button').click()
    if (name === 'packing') assert.equal(await p.inputValue('#limit'), '2')
    await p.click('[data-do="run"]')
    await p.waitForSelector('.story')
    const child = (
      await (await p.request.get(base + '/api/runs/' + p.url().split('/').at(-1))).json()
    ).pkg
    assert.equal(child.record.parent, id)
    verify(child)
    if (name === 'packing') assert.equal(child.story.layout[1].bins.length, 3)
    else assert.equal(child.story.days.length, 5)
    const parent = (await (await p.request.get(base + '/api/runs/' + id)).json()).pkg
    if (name === 'packing') assert.equal(parent.story.layout[1].bins.length, 2)
    else assert.equal(parent.story.days.length, 6)
    console.log('Verified fork and original', name)
    await p.close()
  }
} finally {
  await browser.close()
}
