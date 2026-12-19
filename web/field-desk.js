// Shared field desk. All findings and source identifiers come from a checked record.
import { periods } from './seoul.js'
export const studySource = (month) => ({
  text: periods[month],
  label: 'Seoul · ' + month + ' · days 1–14',
  kind: 'Hourly observations',
  locator:
    'S. Easwaramoorthy (2020) · UCI Seoul Bike Sharing Demand · DOI 10.24432/C5F62R · CC BY 4.0 · selected columns, ISO dates',
})
export const studyQuestion = 'How has Seoul’s cycling culture changed the city?'
const months = [
  ['2018-04', 'April'],
  ['2018-05', 'May'],
  ['2018-10', 'October'],
]
const windows = [
  ['all', 'All day'],
  ['morning', '7–9 am'],
  ['evening', '5–7 pm'],
]
export function fieldDesk({ btn, primary, esc, detail, json, area, demo, info, readerState }) {
  const options = (name, label, values, current) =>
    '<fieldset class="slices"><legend>' +
    label +
    '</legend>' +
    values
      .map(
        ([v, l]) =>
          '<label><input type="radio" name="' +
          name +
          '" value="' +
          v +
          '" ' +
          (current === v ? 'checked' : '') +
          '><span>' +
          l +
          '</span></label>',
      )
      .join('') +
    '</fieldset>'
  function demoActions(receipt) {
    const start =
      !demo || (!receipt?.run && !receipt?.withdrawn)
        ? primary('field', 'Try this Exploration')
        : receipt.withdrawn
          ? '<p>Your publication was withdrawn.</p>'
          : primary('open:' + esc(receipt.run), 'Reopen my Exploration')
    return start + '<a class="outline demo-link" href="#home">Back to Studio</a>'
  }
  function comparison(paired) {
    // This preview reads the included April log only. Full runs use the engine and its checker.
    const rows = periods['2018-04']
      .trim()
      .split('\n')
      .slice(1)
      .map((line) => line.split(','))
    const totals = [0, 0]
    let count = 0
    for (let i = 0; i < 168; i++) {
      const pair = [rows[i], rows[i + 168]]
      if (paired && pair.some((row) => row[3] !== 'Yes')) continue
      count++
      pair.forEach((row, week) => {
        totals[week] += Number(row[2])
      })
    }
    const delta = ((totals[1] - totals[0]) * 100) / totals[0]
    return (
      '<h3>Rentals ' +
      (delta < 0 ? 'fell ' : 'rose ') +
      Math.abs(delta).toFixed(1) +
      '%</h3>' +
      totals
        .map(
          (total, i) =>
            '<div class="demo-week"><span>' +
            (i ? 'April 8–14' : 'April 1–7') +
            '</span><meter min="0" max="110000" value="' +
            total +
            '" aria-label="Week ' +
            (i + 1) +
            ' rentals"></meter><b>' +
            total.toLocaleString('en-US') +
            '</b></div>',
        )
        .join('') +
      '<p>' +
      count +
      ' hours per week. ' +
      (paired
        ? 'Removing both Wednesdays reverses the trend. This comparison alone can’t tell us why people rode.'
        : 'The bikes were unavailable on April 11. What happens if we leave out both Wednesdays?') +
      '</p>'
    )
  }
  const hero = (receipt) =>
    '<section class="han"><div><span class="kicker">OpenExplora demo</span><h1 tabindex="-1">How has Seoul’s cycling culture <em>changed the city?</em></h1><p>Follow the growth of Seoul’s shared bikes, from the weekday rush to long afternoons by the Han River.</p><div id="demo-actions" class="actions">' +
    demoActions(receipt) +
    '</div><small>' +
    (demo
      ? 'Try the comparison below without publishing'
      : 'Private on this Mac · No publication') +
    '</small></div></section>' +
    '<section class="atlas" aria-label="Interactive walkthrough"><div><span class="kicker">Try the comparison</span><h2>Did people really ride less?</h2><p>Compare two weeks in April 2018. Switch to hours when the bikes were available in both weeks and watch the answer change.</p>' +
    '<button class="outline" data-do="demo-compare" aria-pressed="false" aria-controls="demo-result">Match open hours</button></div>' +
    '<div id="demo-result" aria-live="polite" aria-atomic="true">' +
    comparison(false) +
    '</div></section>' +
    '<section class="demo-guide"><h2>How it works</h2><ol><li><b>Ask a question</b>Start with the Seoul study or edit the question. Pick a month and the hours you want to compare.</li>' +
    '<li><b>Check the evidence</b>Inspect the hourly log and the city reports. ' +
    (demo
      ? 'Review the public copy before you publish.'
      : 'Choose whether to follow new evidence.') +
    '</li>' +
    '<li><b>Test the finding</b>Inspect the calculation, then ' +
    (demo
      ? 'save the result and try November in the Mac app.'
      : 'try November to see whether the pattern repeats.') +
    '</li></ol>' +
    '<small>Source · Seoul Bike Sharing Demand, S. Easwaramoorthy (2020), UCI · DOI 10.24432/C5F62R · CC BY 4.0</small></section>'
  function review(question, sources, plan) {
    const month = Object.keys(periods).find((k) => periods[k] === sources[0].text)
    const follow = sources.length === 2
    return (
      '<div class="spread">' +
      btn('field-back', 'Back', 'ArrowLeft', '') +
      '<small>' +
      (demo ? 'Public · Review before publishing' : 'Private · On this Mac') +
      '</small></div><div class="field-plan"><span class="kicker">' +
      (follow ? 'A prediction to challenge' : 'Your Exploration') +
      '</span><h1>' +
      (follow
        ? 'Does the pattern hold?'
        : plan.city
          ? 'A city on two wheels'
          : 'Compare two weeks') +
      '</h1>' +
      area('Your question', 'hour-question', question, 2) +
      (plan.city
        ? '<p>Trace the growth of Seoul’s bike network. Then compare when people ride on weekdays and weekends. Does the pattern hold if we leave out any one day?</p>'
        : '') +
      (month && !follow
        ? options(
            'period',
            plan.city ? 'Choose two weeks · days 1–14 in 2018' : 'Days 1–14 · 2018',
            months,
            month,
          )
        : '') +
      options(
        'window',
        plan.city ? 'Weekly service check · hours included' : 'Hours to compare · inclusive',
        windows,
        plan.window || 'all',
      ) +
      '<p>' +
      (follow
        ? 'Test whether November tells the same story. Different closures could change the result. '
        : '') +
      'Compare weekly totals, then check the same hours on the same days in both weeks. A closure could make one week look quieter.</p>' +
      (plan.city
        ? '<p>On fully open days, compare the share of rentals from 7 to 9:59 am and 1 to 6:59 pm. Timing alone cannot tell us why people rode or whether they drove less.</p>'
        : '') +
      sources
        .map((s, i) =>
          detail(
            'Inspect ' + esc(s.label),
            '<p>' + esc(s.locator) + '</p><pre>' + esc(s.text) + '</pre>',
          ),
        )
        .join('') +
      (plan.city
        ? detail(
            'Inspect figures from two city reports',
            '<p>Selected figures from Seoul Metropolitan Government. The later figures are approximate.</p>' +
              json(plan.city),
          )
        : '') +
      (demo
        ? '<p class="brief-note">Your question, selected logs, calculations and any failures will be public for 24 hours. Others may keep copies. Review the exact material next.</p>'
        : options(
            'pursuit',
            'When should we revisit this?',
            [
              ['once', 'Run once'],
              ['idle', 'Work while idle'],
              ['keep', 'Keep exploring'],
            ],
            plan.mode,
          ) +
          '<p class="brief-note">' +
          (info.hardware?.power.includes('AC Power')
            ? 'On power, Keep exploring can follow corrections as they arrive.'
            : 'Work while idle waits for power and inactivity.') +
          ' Both ongoing choices watch only for corrections to this log while the app is running. Pause or stop from the finding.</p>') +
      detail(
        'Limits and permissions',
        '<p>Four checks · ' +
          plan.seconds +
          ' seconds per run' +
          (demo
            ? ' including queue time · one publication per session.'
            : ' · one result unless you choose ongoing work. Ongoing work stops after eight results or ' +
              plan.seconds * 8 +
              ' seconds, subject to the daily budget.') +
          ' Stop on error or cancellation. Only the reviewed evidence is used. No web lookups or training in this test.</p>',
      ) +
      (!demo
        ? '<p class="field-reader">' +
          (readerState().ready
            ? esc(readerState().name) +
              ' leads the local review. Independent checks calculate the result.'
            : 'Core checks only · Your local reader is unavailable or still setting up.') +
          '</p>'
        : '') +
      '<div class="actions">' +
      primary('field-accept', demo ? 'Review publication' : 'Start private Exploration') +
      '</div></div>'
    )
  }
  function mac() {
    const a = info.artifact
    const editions = (info.editions || [])
      .map(
        (e) =>
          '<div class="download-choice"><b>OpenExplora ' +
          esc(e.title) +
          '</b><p>' +
          esc(
            e.title === 'Standard'
              ? 'Glimmer 1.5 · Text and images · 24 GiB or more · macOS 26.2+'
              : 'Gemma 4 E4B · Text only · macOS 26+ · Testing on lower-memory Macs is ongoing',
          ) +
          '</p><a class="primary" href="' +
          esc(e.path) +
          '" download>Download ' +
          esc(e.title) +
          ' · ' +
          (e.bytes / 1e9).toFixed(2) +
          ' GB</a>' +
          detail('SHA-256', '<pre>' + esc(e.sha256) + '</pre>') +
          '</div>',
      )
      .join('')
    return (
      '<p>Apple silicon Mac mini or MacBook. The core engine and the November log are included. Standard includes Glimmer for text and image review. Lite includes Gemma 4 E4B for text. Core checks work offline in both editions.</p>' +
      (editions
        ? (info.editions.every((e) => e.release)
            ? '<p>Version 0.1.0 · Signed by Blerbz LLC and notarized by Apple. Allow space for both the ZIP and the expanded app. Unzip it, then drag OpenExplora to Applications.</p>'
            : '<p>Version 0.1.0 · Development builds. Apple distribution checks pending.</p>') +
          editions
        : a
          ? '<p>Local development build ' +
            esc(a.version) +
            ' · ' +
            (a.bytes / 1e6).toFixed(1) +
            ' MB · Core tools and model setup only. Apple distribution checks pending.</p><a class="primary" href="/OpenExplora-arm64.zip" download>Download development ZIP</a>' +
            detail('SHA-256', '<pre>' + esc(a.sha256) + '</pre>')
          : '<p>The Mac download is in preparation. Save your Exploration now and open it after installation.</p>') +
      '<p>After installation, choose Open Exploration and select your .openexplora file. The local checker verifies every step before you decide whether to continue.</p>'
    )
  }
  function trail(r, s, c) {
    const a = s.decision.artifact
    const continuity =
      !demo && a.study && a.study !== '2018-11'
        ? '<div class="carry"><div><b>Does it hold in November?</b><p>Test the pattern against a different mix of open days.</p></div>' +
          primary('november', 'Try November') +
          '</div>'
        : ''
    return (
      (r.imported
        ? '<p class="trace-note">Verified local copy · Original ' +
          esc(r.parent) +
          ' · Computation reproduced. Source authenticity is a separate check.</p>'
        : '') +
      continuity +
      (c.standing?.current === r.id && c.standing.state !== 'stopped'
        ? '<div class="actions">' + btn('correct-hours', 'Add a correction', 'FilePlus') + '</div>'
        : '') +
      (r.series
        ? '<section class="carry"><div><b>Revision ' +
          r.series.number +
          '</b><p>' +
          esc(r.series.reason) +
          '</p></div>' +
          btn('compare-hours', 'Compare revisions', 'History') +
          '</section>'
        : '')
    )
  }
  function keep(r, c) {
    return (
      '<section class="field-save"><h2>Keep exploring</h2><p>Save the readable finding, or take the evidence and checker together.</p><div class="actions">' +
      btn('html', 'Offline report', 'FileText') +
      btn('bundle', 'Evidence & checker', 'Download') +
      (demo ? primary('carry', 'Continue on my Mac') : btn('export', 'Save record', 'Download')) +
      '</div></section>'
    )
  }
  function challenge(a) {
    return (
      '<section class="counter"><h2>What if you counted every hour?</h2><p>Include the closed hours and their partners. This exploratory calculation leaves the checked result intact.</p>' +
      btn('switch-hours', 'Include every selected hour', 'RefreshCw') +
      '<p id="what-if" aria-live="polite">Verified · ' +
      esc(a.adjusted) +
      '</p></section>'
    )
  }
  function stewardship(canEdit) {
    return demo
      ? '<div class="actions steward">' +
          btn('flag-public', 'Report publication', '', '') +
          (canEdit ? btn('withdraw-public', 'Withdraw my publication', '', '') : '') +
          '</div>'
      : ''
  }
  return { hero, demoActions, comparison, review, mac, trail, keep, challenge, stewardship }
}
