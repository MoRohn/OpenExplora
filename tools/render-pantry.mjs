// Optional. The case and its checks do not need Chrome or Playwright.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import './check-pantry.mjs'

const read = (name) => readFileSync('examples/pantry/' + name, 'utf8')
const durations = new Map(
  read('pickups.csv')
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [key, , minutes] = line.split(',')
      return [key, Number(minutes)]
    }),
)
const five = (name) =>
  JSON.parse(read(name + '.json'))
    .record.steps.at(-1)
    .artifact.result.results.find((x) => x.cost === 5).options
const [listed, grouped] = five('original')
const revised = five('cedar')[2]
const font = readFileSync('web/vendor/dm-sans.woff2').toString('base64')
const styles = `
@font-face{font-family:DM;src:url(data:font/woff2;base64,${font})}
*{box-sizing:border-box}
body{margin:0;width:956px;font:18px DM;color:#133d3d;background:#f6f8f5;font-variant-numeric:tabular-nums}
main{padding:30px 36px 26px}
header{display:flex;align-items:center;justify-content:space-between}
h1{font-size:35px;letter-spacing:-1.3px;margin:5px 0 0;line-height:1.15}
small{color:#116657;font-weight:780;letter-spacing:2px;font-size:15px}
section{margin:24px 0 0}
h2{margin:0 0 9px;display:flex;justify-content:space-between;font-size:21px;letter-spacing:-.4px}
h2 span{font-weight:480;color:#47615f;margin-left:8px;font-size:18px}
h2 strong{color:#116657}
.track{display:flex;align-items:center;height:61px;background:#e4ebe7;border-radius:7px}
.job{height:100%;border-radius:7px;background:#cce8df;color:#0c4e44;display:grid;place-content:center;text-align:center;box-shadow:inset 0 0 0 1.5px #f6f8f5;font-weight:730;letter-spacing:-.4px}
b{font-size:16px;font-weight:560}
.late{color:#8e321c;background:#ffdac5}
.cedar{background:#085c50;color:white}
.gap{height:40%;background:repeating-linear-gradient(120deg,transparent 0 4px,#819590 4px 6px);border-block:2px solid #e4ebe7}
footer{margin-top:24px;border-top:1px solid #bdcfca;display:flex;align-items:center;padding-top:18px;gap:21px;color:#375654;font-size:17px;font-weight:540}
i{display:inline-block;width:24px;height:16px!important;vertical-align:-2px;margin-right:7px;border-radius:3px;background:#cce8df}
footer span:last-child{margin-left:auto}
`
function row(option, title, detail) {
  let last = 0
  const blocks = option.timeline
    .map(({ key, finish, late }) => {
      const minutes = durations.get(key)
      const gap = finish - last - minutes
      last = finish
      const focus = option === revised && key === 'Cedar'
      return (
        (gap ? `<div class="gap" style="width:${gap * 9.5}px"></div>` : '') +
        `<div class="job ${late ? 'late' : focus ? 'cedar' : ''}" style="width:${minutes * 9.5}px">${key}<b>${finish}${late ? ' !' : focus ? ' ✓' : ''}</b></div>`
      )
    })
    .join('')
  return `<section><h2><div>${title}<span>${detail}</span></div><strong>${7 - option.late} of 7 on time</strong></h2><div class="track">${blocks}</div></section>`
}
const chart = `<!doctype html><meta charset="UTF-8"><style>${styles}</style>
<main>
<header><div><small>FOOD BANK &nbsp; / &nbsp; SIMULATED SHIFT</small>
<h1>What changes when Cedar can wait a minute?</h1></div>
<svg width="89" height="54" viewBox="0 0 89 54" fill="none" stroke="#135f52" stroke-linejoin="round" stroke-linecap="round" stroke-width="3">
<path fill="#cce8df" d="M10 33V6H58V41H10M58 16H72L84 30V41H58Z"/>
<path d="M66 16V30H84M3 23H18M6 31H15M31 22L37 28L47 16"/>
<circle cx="26" cy="42" r="7" fill="#f6f8f5"/><circle cx="70" cy="42" r="7" fill="#f6f8f5"/>
</svg></header>
${row(listed, 'Earliest cutoff first', 'Six size changes')}
${row(grouped, 'Group by carton size', 'Ash finishes at 73, due at 14')}
${row(revised, 'Move Cedar from 39 to 40 and reorder', 'Cedar finishes exactly at 40')}
<footer><span><i></i>On time</span><span><i class="late"></i>Late !</span><span><i class="gap"></i>5 min to switch sizes</span><span>Numbers show minutes from opening to finish</span></footer>
</main>`
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 956, height: 700 },
    deviceScaleFactor: 2,
  })
  await page.setContent(chart)
  await page.evaluate(() => document.fonts.ready)
  await page.locator('main').screenshot({ path: 'docs/renders/pantry-shift.png' })
} finally {
  await browser.close()
}
