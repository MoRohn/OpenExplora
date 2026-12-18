import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const base = process.env.OE_URL || 'http://127.0.0.1:4331'
const ids = JSON.parse(readFileSync('.work/after-ids.json', 'utf8'))
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
})
await page.goto(base)
await page.waitForSelector('.voyage')
await page.evaluate(() => document.fonts.ready)
await page.waitForLoadState('networkidle')
await page.screenshot({ path: 'docs/renders/studio.png' })
for (const [name, id] of Object.entries(ids)) {
  await page.goto(base + '/#run/' + id)
  await page.waitForSelector('.story.' + name)
  const { pkg } = await (await page.request.get(base + '/api/runs/' + id)).json()
  const result = await page.evaluate(
    async (pkg) => (await import('/exhibit.js')).report(pkg.story, pkg.record, null, pkg.challenge),
    pkg,
  )
  assert(!result.includes('/Users/') && !result.includes('<script'))
  writeFileSync('examples/' + name + '.html', result)
  await page.locator('[data-do="outputs"]').first().click()
  const downloading = page.waitForEvent('download', { timeout: 7000 })
  await page.click('[data-do="bundle"]')
  await (await downloading).saveAs('examples/' + name + '.zip')
  await page.keyboard.press('Escape')
  await page.locator('#challenge summary').last().click()
  await page.locator('#challenge details[open] a').click()
  await page.waitForSelector('dialog.inspection')
  await page.keyboard.press('Escape')
  if (name !== 'solar') continue
  await page.locator('.lead .day').first().focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector('dialog.inspection')
  assert((await page.locator('mark').innerText()).includes('2026-06-01,Clear,20'))
  await page.keyboard.press('Escape')
  assert(
    await page
      .locator('.lead .day')
      .first()
      .evaluate((el) => document.activeElement === el),
  )
  await page.click('[data-show=play]')
  await page.click('[data-show=play]')
  const folder = '.work/clip'
  mkdirSync(folder, { recursive: true })
  await page.addStyleTag({
    content:
      '.frame .day-chart>small{display:none}.frame{width:960px!important;height:540px!important;gap:8px;padding:35px 55px;background:#eff4ee;border-radius:0}.frame h3{font-size:33px}.frame p{font-size:21px;line-height:1.4}.frame small{font-size:17px}.frame .day{font-size:18px}.frame img{height:230px}.frame .cite{text-decoration:none}.frame .day-chart{gap:4px}.frame .spread{margin:0}',
  })
  let time = 0,
    txt = 'WEBVTT\n\n',
    concat = ''
  const stamp = (t) => new Date(t * 1000).toISOString().slice(11, 23)
  for (const [i, c] of pkg.story.cues.entries()) {
    await page.click('[data-show="' + i + '"]')
    await page.locator('[data-slide="' + i + '"]').screenshot({ path: folder + '/' + i + '.png' })
    txt += stamp(time) + ' --> ' + stamp(time + c.seconds) + '\n' + c.title + '\n' + c.text + '\n\n'
    concat += "file '" + i + ".png'\nduration " + c.seconds + '\n'
    time += c.seconds
  }
  writeFileSync(folder + '/frames.txt', concat + "file '2.png'\n")
  writeFileSync('examples/solar.vtt', txt)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'concat',
    '-i',
    folder + '/frames.txt',
    '-vf',
    'crop=960:540,fps=24,format=yuv420p',
    '-t',
    String(time),
    '-c:v',
    'libx264',
    '-crf',
    '16',
    '-movflags',
    '+faststart',
    '-metadata',
    'title=OpenExplora | Rooftop solar · Illustrated fixture',
    'examples/solar.mp4',
  ])
}
await browser.close()
