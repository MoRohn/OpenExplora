import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { samples, infer } from '../web/plans.js'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const base = process.env.OE_URL || 'http://127.0.0.1:4331'
const stage = process.argv[2] || 'after',
  out = 'docs/renders/' + stage + '/'
const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ reducedMotion: 'reduce' })
const page = await context.newPage()
// The previous record view remains available for replay. Exercise it with the
// identical response, withholding only the new derived presentation.
if (stage === 'before')
  await context.route('**/api/runs/*', async (route) => {
    const response = await route.fetch(),
      json = await response.json()
    delete json.pkg.story
    await route.fulfill({ response, json })
  })
async function capture(page, width, path) {
  await page.setViewportSize({ width, height: 800 })
  await page.evaluate(() => document.fonts.ready)
  await page.setViewportSize({
    width,
    height: await page.evaluate(() => document.documentElement.scrollHeight),
  })
  await page.waitForTimeout(120)
  await page.screenshot({ path, fullPage: false })
}
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto(base)
const results = {}
for (const [name, d] of [
  ['packing', samples[0]],
  ['solar', samples[1]],
  [
    'retrieval',
    { question: 'Can shorter passages preserve citations?', sources: [], method: 'retrieval' },
  ],
]) {
  const plan = infer(d.question, d.sources)
  if (d.method) plan.method = d.method
  const response = await context.request.post(base + '/api/run', {
    headers: { Origin: base, 'X-OpenExplora': '1' },
    data: { ...d, plan },
  })
  const { id } = await response.json()
  assert.ok(id)
  results[name] = id
  await page.goto(base + '/')
  await page.goto(base + '/#run/' + id)
  await page.waitForFunction(
    () =>
      document.querySelector('main').innerText.toLowerCase().includes('complete') ||
      document.querySelector('.story'),
    null,
    { timeout: 6000 },
  )
  await page.waitForTimeout(450)
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 970 })
    await page.evaluate(() => document.fonts.ready)
    await capture(page, width, out + name + '-' + width + '.png')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (overflow > 0) throw Error(name + ' overflow ' + overflow)
    if (stage === 'after' && width !== 768) {
      const report = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
      console.log(
        name,
        width,
        report.violations.map((x) => [
          x.id,
          x.nodes
            .map((n) => n.target.join())
            .slice(0, 4)
            .join(','),
        ]),
      )
    }
  }
  const zoom = await browser.newPage({
    viewport: { width: 720, height: 480 },
    deviceScaleFactor: 2,
  })
  if (stage === 'before')
    await zoom.route('**/api/runs/*', async (route) => {
      const response = await route.fetch(),
        json = await response.json()
      delete json.pkg.story
      await route.fulfill({ response, json })
    })
  await zoom.goto(page.url())
  await zoom.waitForSelector('main h2')
  await capture(zoom, 720, out + name + '-zoom.png')
  await zoom.close()
  await page.pdf({
    path: out + name + '.pdf',
    format: 'A4',
    printBackground: true,
    margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
  })
}
writeFileSync('.work/' + stage + '-ids.json', JSON.stringify(results))
await browser.close()
