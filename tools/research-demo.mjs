import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { verify } from '../engine/record.mjs'
const root = process.env.OE_URL || 'http://127.0.0.1:4331'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 920 },
  reducedMotion: 'reduce',
})
const p = await ctx.newPage()
p.setDefaultTimeout(6500)
p.on('pageerror', (e) => console.log('ERROR', e.message))
const click = (id) =>
  p
    .locator('[data-do="' + id + '"]')
    .first()
    .click()
const get = async () =>
  (await (await p.request.get(root + '/api/runs/' + p.url().split('/').at(-1))).json()).pkg
async function run() {
  await click('run')
  await p.waitForSelector('.story.research')
  const pkg = await get()
  verify(pkg)
  console.log(
    pkg.story.title,
    pkg.record.plan.lesson,
    pkg.record.steps.map((x) => x.usage.wallMs),
  )
  return pkg
}
async function save(name) {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'docs/renders/' + name + '.png', fullPage: true })
  const findings = await new AxeBuilder({ page: p })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  console.log(
    name,
    'axe',
    findings.violations.map((v) => [v.id, v.nodes[0].target]),
  )
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
}
try {
  await p.goto(root)
  await click('all')
  await click('sample:7')
  await click('explore')
  const a = await run()
  assert.equal(a.story.analysis.current.percent, 20)
  await save('juniper-first')
  await click('update-record')
  const b = await run()
  assert.equal(b.record.parent, a.record.id)
  assert.equal(b.story.analysis.current.percent, -4)
  await save('juniper-return')
  await p.setViewportSize({ width: 390, height: 844 })
  await save('juniper-phone')
  await p.locator('.omitted').first().click()
  assert.match(await p.locator('dialog mark').innerText(), /missing telemetry/)
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.pdf({
    path: 'docs/renders/juniper.pdf',
    format: 'A4',
    printBackground: true,
    margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
  })
  await click('outputs')
  const download = p.waitForEvent('download')
  await click('bundle')
  await (await download).saveAs('examples/juniper.zip')
  await p.keyboard.press('Escape')
  const folder = mkdtempSync('.work/review-')
  try {
    execFileSync('unzip', ['-q', 'examples/juniper.zip', '-d', folder])
    console.log(
      execFileSync(process.execPath, ['--permission', '--allow-fs-read=.', 'verify.mjs'], {
        cwd: folder,
        encoding: 'utf8',
      }),
    )
    for (const [f, n] of Object.entries({
      'index.html': 'html',
      'finding.md': 'md',
      'daily.csv': 'csv',
      'comparison.svg': 'svg',
    })) {
      const text = readFileSync(folder + '/' + f, 'utf8')
      assert(!text.includes('/Users/'))
      writeFileSync('examples/juniper.' + n, text)
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  await click('learn')
  await p.waitForSelector('dialog[open] [data-do="sample:9"]')
  await click('sample:9')
  await click('explore')
  assert.ok(await p.isChecked('#use-lesson'))
  const c = await run()
  assert.equal(c.story.analysis.current.groups[0].mean, 3)
  assert.equal(c.story.analysis.missed.length, 0)
  await save('transfer')
  await click('rollback')
  await p.waitForSelector('dialog[open] [data-do="sample:9"]')
  await click('sample:9')
  await click('explore')
  const no = await run()
  assert.equal(no.record.plan.lesson, false)
  assert.equal(no.record.steps[0].artifact.policy, 'direct-links/1')
  assert.equal(no.story.analysis.status, 'unavailable')
  console.log('Rollback returned to unresolved.')
} finally {
  await browser.close()
}
