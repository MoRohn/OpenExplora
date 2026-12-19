// Optional chart reproduction with Playwright and Chrome. Uses only local fonts and data.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { ledger } from './check-mars-water.mjs'

const points = []
const peak = ledger(900, 870, 3, (day, liters) => {
  if (day >= 870 && day <= 873 && points.length < 4) points.push({ day, liters })
})
const font = readFileSync('web/vendor/dm-sans.woff2').toString('base64')
const x = (i) => 78 + 165 * i
const y = (l) => 408 - l * 3.65
const line = points.map(({ liters }, i) => [x(i), y(liters)].join(',')).join(' ')
const chart = `<!doctype html><meta charset="utf-8">
<style>
@font-face{font-family:DM;src:url(data:font/woff2;base64,${font})}
body{margin:0;font:18px DM;font-variant-numeric:tabular-nums}
svg{display:block;background:#091727;fill:#f2f8ff}
.label{font-size:15px;letter-spacing:2px;fill:#93cfe9;font-weight:770}
.note{font-size:17px;fill:#c1d4e5}
.value{font-size:23px;font-weight:730}
</style>
<svg width="960" height="526" viewBox="0 0 960 526">
<defs>
 <radialGradient id="mars" cx=".16" cy=".26" r=".84"><stop stop-color="#ffba88"/><stop offset=".55" stop-color="#cf644a"/><stop offset=".83" stop-color="#813b3b"/><stop offset="1" stop-color="#1d2133"/></radialGradient>
 <linearGradient id="water" x2="0" y2="1"><stop stop-color="#48dbec" stop-opacity=".34"/><stop offset="1" stop-color="#48dbec" stop-opacity=".02"/></linearGradient>
 <clipPath id="planet"><circle cx="841" cy="50" r="108"/></clipPath>
 <clipPath id="positive"><rect width="640" height="408"/></clipPath>
 <clipPath id="short"><rect y="408" width="640" height="65"/></clipPath>
</defs>
<g fill="#c8e4ff">${Array.from({ length: 42 }, (_, i) => `<circle cx="${622 + ((i * 37) % 329)}" cy="${(i * i * 47) % 151}" r="${0.6 + (i % 3) * 0.38}" opacity="${0.35 + (i % 5) * 0.1}"/>`).join('')}</g>
<g clip-path="url(#planet)">
<circle cx="841" cy="50" r="108" fill="url(#mars)"/>
<g fill="none" stroke="#602333" opacity=".32" transform="rotate(-20 841 50)">
<path stroke-width="9" d="M710 20Q754 34 794 20T888 32T970 20 M740 112Q790 83 838 115T950 108"/>
<path stroke-width="23" d="M720 53Q762 45 790 70T875 56T980 78"/>
<path stroke-width="3" d="M733 38Q750 36 793 46T878 34 M733 85Q770 77 813 93T904 79"/>
</g>
</g>
<path d="M743 4C666 41 617 95 651 114S841 124 959 52" fill="none" stroke="#ffd4b9" stroke-width="1.4"/>
<circle cx="706" cy="121" r="5" fill="#fff"/>
<text x="38" y="40" class="label">MARS MISSION &nbsp; / &nbsp; 900 DAYS &nbsp; / &nbsp; SIMULATION</text>
<text x="36" y="91" font-size="40" font-weight="760" letter-spacing="-1.5">When the water loop stops</text>
<text x="38" y="130" fill="#c1d4e5" font-size="20">Four crew · 15 L per day · 98% recovered after restart</text>
<path d="M38 177H922M646 202V488" stroke="#36526c"/>
<text x="38" y="211" class="label">RESERVE BALANCE BEFORE RESTART</text>
<rect x="38" y="408" width="571" height="49" fill="#452635" opacity=".6"/>
<line x1="38" y1="408" x2="610" y2="408" stroke="#f8ac8d" stroke-dasharray="6 4"/>
<text x="42" y="431" class="note">0 L</text>
<polygon points="${line} ${x(3)},408 ${x(0)},408" fill="url(#water)" clip-path="url(#positive)"/>
<polyline points="${line}" fill="none" stroke="#6ae0f1" stroke-width="4" clip-path="url(#positive)"/>
<polyline points="${line}" fill="none" stroke="#ffa989" stroke-width="4" clip-path="url(#short)"/>
${points
  .map(
    ({ day, liters }, i) => `
<g text-anchor="middle">
<path d="M${x(i)} ${y(liters)}V458" stroke="#88acc0" stroke-dasharray="2 5"/>
<circle cx="${x(i)}" cy="${y(liters)}" r="7" stroke="#091727" stroke-width="3" fill="${liters < 0 ? '#ffa989' : '#6ae0f1'}"/>
<text x="${x(i) + (liters < 0 ? -60 : 0)}" y="${y(liters) + (liters < 0 ? 8 : -17)}" class="value" fill="${liters < 0 ? '#ffb18c' : 'white'}">${liters < 0 ? '−' + Math.abs(liters) : liters} L</text>
<text x="${x(i)}" y="487" class="note">Day ${day}</text></g>`,
  )
  .join('')}
<text x="680" y="211" class="label">WATER BUDGET</text>
<text x="680" y="262" font-size="33" font-weight="700">300 L</text>
<text x="680" y="288" class="note">Starting reserve</text>
<text x="680" y="347" font-size="33" font-weight="700">${peak / 1000} L</text>
<text x="680" y="373" class="note">Peak draw by day 873</text>
<text x="680" y="435" font-size="33" font-weight="700" fill="#ffb18c">${-points[3].liters} L short</text>
<text x="680" y="462" class="note">Recycled water arrives</text>
<text x="680" y="485" class="note">after the third draw.</text>
</svg>`
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 960, height: 526 },
    deviceScaleFactor: 2,
  })
  await page.setContent(chart)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'docs/renders/mars-water.png' })
} finally {
  await browser.close()
}
