import { recordURL } from './measurements.js'
import { displayStory } from './research-report.js'
import { roleOf } from './provenance.js'
import { sensitivity } from './outputs.js'
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const fmt = (n) => String(+n.toFixed(2))
const proof = (id, label, cls = 'cite') =>
  '<a class="' + cls + '" href="#e-' + id + '" data-evidence="' + id + '">' + label + '</a>'
export function evidence(e, s) {
  return (
    '<section class="source" id="e-' +
    e.id +
    '"><span class="tag">' +
    esc(e.kind) +
    '</span><h3 id="heading-' +
    e.id +
    '">' +
    esc(e.name) +
    '</h3><p>' +
    esc(e.location) +
    '</p><pre tabindex="0" role="region" aria-labelledby="heading-' +
    e.id +
    '"><mark>' +
    esc(e.body) +
    '</mark></pre><p>' +
    esc(e.scope) +
    '</p><small>' +
    esc(s.rights) +
    ' · ' +
    esc(s.visibility) +
    '</small></section>'
  )
}
function bins(s) {
  return (
    '<div class="bins">' +
    s.layout
      .map(
        (set, i) =>
          '<div><h3>' +
          set.name +
          ' <span>' +
          set.bins.length +
          ' boxes</span></h3>' +
          set.bins
            .map(
              (b, j) =>
                '<div class="carton"><div class="weights">' +
                b.items
                  .map(
                    (t) =>
                      '<button data-item="' +
                      t.id +
                      '" aria-label="Follow item ' +
                      t.id +
                      ', ' +
                      t.weight +
                      ' kg" style="width:' +
                      (t.weight / s.capacity) * 100 +
                      '%"><b>' +
                      t.weight +
                      '</b><small>' +
                      t.id +
                      '</small></button>',
                  )
                  .join('') +
                '</div>' +
                proof(
                  b.key,
                  'Box ' + (j + 1) + ' · ' + b.total + ' kg · ' + b.spare + ' kg spare',
                  'box-link',
                ) +
                '</div>',
            )
            .join('') +
          '</div>',
      )
      .join('') +
    '</div>'
  )
}
function chart(s) {
  const max = Math.max(...s.days.map((d) => d.value), 0),
    min = Math.min(...s.days.map((d) => d.value), 0),
    span = max - min || 1
  const start = (-min / span) * 100
  return (
    '<div class="day-chart"><div class="spread"><b>' +
    esc(s.unit) +
    '</b><small>n = ' +
    s.days.length +
    '</small></div>' +
    s.days
      .map((d) =>
        proof(
          d.id,
          '<span>' +
            esc(d.label) +
            '</span><span>' +
            esc(d.group) +
            '</span><span class="track"><i style="left:' +
            Math.min(start, start + (d.value / span) * 100) +
            '%;width:' +
            (Math.abs(d.value) / span) * 100 +
            '%"></i><strong style="left:' +
            start +
            '%"></strong></span><b>' +
            fmt(d.value) +
            '</b>',
          'day ' + (d.group === s.groups[0].label ? 'a' : 'b'),
        ),
      )
      .join('') +
    '<small>Scale from ' +
    min +
    ' to ' +
    max +
    ' · select a row to inspect</small></div>'
  )
}
function score(s) {
  return (
    '<div class="score"><div class="scores"><b>Method</b><b>Tokens</b><b>Recall</b><b>Missed<br>exceptions</b></div>' +
    s.scores
      .map((m, i) =>
        proof(
          'score-' + i,
          '<span>' +
            ['Full context', 'Selected', 'Random'][i] +
            '</span><span>' +
            m.whitespaceTokens +
            '</span><span>' +
            Math.round(m.recall * s.denominator) +
            ' / ' +
            s.denominator +
            '</span><b>' +
            m.missed +
            '</b>',
          'scores',
        ),
      )
      .join('') +
    '</div>'
  )
}
function still(s, i) {
  const cue = s.cues[i]
  if (s.continuity) {
    const values =
      i === 1
        ? []
        : i === 2 && s.comparisons
          ? s.comparisons.slice(1)
          : s.comparisons?.slice(0, 1) || []
    return (
      '<div class="frame" data-slide="' +
      i +
      '"><small>OpenExplora · Revision ' +
      s.continuity.stage +
      ' · ' +
      (i + 1) +
      ' / 3</small><h3>' +
      esc(cue.title) +
      '</h3>' +
      (values.length
        ? values
            .map(
              (row) =>
                '<div class="spread"><b>' +
                esc(row.name) +
                '</b><strong>' +
                (row.delta > 0 ? '+' : '') +
                fmt(row.delta) +
                ' ' +
                esc(s.unit) +
                '</strong></div>',
            )
            .join('')
        : '<div class="tag">' + esc(s.continuity.forecast) + '</div>') +
      '<p>' +
      proof(cue.id, esc(cue.text)) +
      '</p></div>'
    )
  }
  return (
    '<div class="frame f' +
    i +
    '" data-slide="' +
    i +
    '"><div class="spread"><small>OpenExplora · Illustrated fixture</small><small>0' +
    (i + 1) +
    ' / 03</small></div><h3>' +
    esc(cue.title) +
    '</h3>' +
    (i === 0
      ? '<img src="/brand/roof.svg" alt="Illustrated rooftop panels beneath a cloud. Site and date unknown.">'
      : i === 1
        ? chart(s)
        : '<div class="missing"><b>Same roof?</b><b>Same dates?</b><b>Sunlight data?</b></div>') +
    '<p><small>' +
    esc(cue.label) +
    '</small><br>' +
    proof(cue.id, esc(cue.text)) +
    '</p></div>'
  )
}
function player(s) {
  return (
    '<section id="sequence"><h2>' +
    (s.continuity ? 'Follow the evidence' : 'From claim to open question') +
    '</h2><div class="film">' +
    s.cues.map((_, i) => still(s, i)).join('') +
    '</div><div class="actions no-print"><button class="primary" data-show="play">Play explanation</button><button class="outline" data-show="all">All stills</button><div class="row">' +
    s.cues
      .map((_, i) => '<button class="outline" data-show="' + i + '">' + (i + 1) + '</button>')
      .join('') +
    '</div></div><details><summary>Transcript and timing</summary>' +
    s.cues
      .map(
        (cue, i) =>
          '<p>' +
          proof(
            cue.id,
            '<b>' +
              s.cues.slice(0, i).reduce((a, c) => a + c.seconds, 0) +
              ' s</b> · ' +
              esc(cue.text),
          ) +
          '</p>',
      )
      .join('') +
    '</details><small>Silent reconstruction · ' +
    esc(s.rights) +
    '</small></section>'
  )
}
export function bindPlayer() {
  const frames = [...document.querySelectorAll('.frame')]
  if (!frames.length) return
  const play = document.querySelector('[data-show=play]')
  const cues = JSON.parse(document.querySelector('#sequence').dataset.timing)
  let i = 0,
    clock
  function show() {
    frames.forEach((f, j) => (f.hidden = i !== -1 && i !== j))
  }
  function pause() {
    clearTimeout(clock)
    clock = null
    play.textContent = 'Play explanation'
  }
  function advance() {
    if (!play.isConnected) return
    show()
    play.textContent = 'Pause'
    clock = setTimeout(() => {
      if (i === frames.length - 1) {
        pause()
        i = 0
        play.textContent = 'Replay'
      } else {
        i++
        advance()
      }
    }, cues[i] * 1000)
  }
  document.querySelectorAll('[data-show]').forEach(
    (b) =>
      (b.onclick = () => {
        const action = b.dataset.show
        if (action === 'play') {
          if (clock) pause()
          else {
            i = Math.max(0, i)
            advance()
          }
        } else {
          pause()
          i = action === 'all' ? -1 : Number(action)
          show()
        }
      }),
  )
  show()
}
function revision(s) {
  const a = s.analysis
  if (!a.current) return '<p>' + esc(s.turn) + '</p>'
  const span = Math.max(...a.covered.map((x) => x.value), 1)
  const mark = (x) => (x > 0 ? '+' : '') + fmt(x) + '%'
  const daily = a.current.groups
    .map(
      (g) =>
        '<div class="period"><div class="spread"><b>' +
        esc(g.window) +
        '</b><small>' +
        g.n +
        ' / ' +
        g.total +
        ' observed</small><strong>' +
        fmt(g.mean) +
        ' ' +
        esc(a.unit) +
        '/day</strong></div><div class="register">' +
        a.covered
          .filter((x) => x.window === g.window)
          .map((x) =>
            proof(
              'reading-' + x.line,
              '<span class="column"><i style="height:' +
                (100 * x.value) / span +
                '%"></i><b>' +
                (x.excluded ? '×' : fmt(x.value)) +
                '</b></span><small>' +
                x.id +
                '</small>',
              'reading-day' + (x.excluded ? ' omitted' : ''),
            ),
          )
          .join('') +
        '</div></div>',
    )
    .join('')
  return (
    '<div class="meter">' +
    (a.missed.length
      ? '<div class="versions">' +
        proof(
          'calendar',
          '<small>Counting all marks</small><strong>' +
            mark(a.calendar.percent) +
            '</strong><small>' +
            a.calendar.groups.map((g) => fmt(g.mean)).join(' → ') +
            ' ' +
            esc(a.unit) +
            '/day</small>',
          'old-rate',
        ) +
        proof(
          'current',
          '<small>Observed days</small><strong>' +
            mark(a.current.percent) +
            '</strong><small>' +
            a.current.groups.map((g) => fmt(g.mean)).join(' → ') +
            ' ' +
            esc(a.unit) +
            '/day</small>',
          'new-rate',
        ) +
        '</div>'
      : '') +
    daily +
    '<small>Day number · common scale from zero' +
    (a.missed.length
      ? a.policies.some((x) => x.closed)
        ? ' · × marks a closed day'
        : ' · × marks missing telemetry'
      : '') +
    '</small></div>'
  )
}
function lineage(s) {
  const source = (i) =>
    proof('source-' + i, esc(s.lineage.find((x) => x.id === 'source-' + i)?.date || 'View record'))
  const a = s.analysis
  return (
    '<h2>Follow the evidence</h2>' +
    (!a.current
      ? s.lineage
          .slice(0, 3)
          .map((x) =>
            proof(
              x.id,
              '<small>' + esc(x.name) + ' · ' + esc(x.locator) + '</small><br>' + esc(x.excerpt),
              'quote',
            ),
          )
          .join('')
      : '') +
    '<p>' +
    esc(s.family) +
    ' ' +
    esc(s.turn) +
    '</p>' +
    (a.policies?.length
      ? '<div class="editions-log">' +
        a.policies
          .map(
            (v) =>
              '<div><b>Edition ' +
              v.edition +
              '</b> ' +
              source(v.i) +
              '<p>' +
              esc(
                v.valid
                  ? 'Zeros are measured days.'
                  : v.window + ' · exclude only rows ' + v.ids.join(', ') + '.',
              ) +
              '</p></div>',
          )
          .join('') +
        '</div>'
      : '') +
    '<details class="chain"><summary>Source trail · ' +
    s.lineage.length +
    ' extracts</summary>' +
    s.lineage
      .map((x) =>
        proof(
          x.id,
          '<b>' + esc(x.name) + '</b><small>' + esc(x.kind) + ' · ' + esc(x.locator) + '</small>',
          'path-link',
        ),
      )
      .join('') +
    '</details>' +
    '<details class="chain"><summary>Predictions and checks</summary>' +
    s.trail
      .map(
        (t) =>
          '<p><strong>' +
          esc(t.gap) +
          '</strong> · ' +
          esc(t.prediction) +
          '<br>' +
          esc(t.observation) +
          '</p>',
      )
      .join('') +
    '</details>'
  )
}
function discoveryView(s) {
  const p = s.protocol
  const sources = s.sources
    .map((i) => {
      const e = s.exhibits.find((x) => x.id === 'source-' + i)
      return proof(
        e.id,
        '<small>' + esc(e.kind) + '</small><br><b>' + esc(e.name) + '</b>',
        'quote',
      )
    })
    .join('')
  let visual = '',
    more =
      '<h2>What set the test in motion</h2><div class="origins">' +
      sources +
      '</div><p>' +
      esc(s.matchedObservation || '') +
      ' ' +
      esc(p.link.mapping) +
      '</p><p>' +
      esc(s.turn) +
      '</p>'
  if (s.repeat) more = '<p class="context">' + esc(s.repeat) + '</p>' + more
  if (!p.selected)
    return {
      visual,
      more: more + '<p>' + proof('step-2', 'Inspect the inconclusive search') + '</p>',
    }
  if (!s.rows && !s.schedules)
    return { visual, more: more + '<p>' + proof('step-2', esc(p.claim)) + '</p>' }
  if (s.schedules) {
    const names = ['Fixed', 'Moving', 'Best minimum']
    visual =
      '<div class="readout"><div class="tag">Distinct starts detected</div><div class="clock-grid"><b>Offset</b><b>−1</b><b>0</b><b>+1</b>' +
      s.schedules
        .map(
          (row, i) =>
            '<div><b>' +
            names[i] +
            '</b><small>' +
            row.offsets.join(' ') +
            '</small></div>' +
            row.scores
              .map((v) =>
                proof(
                  i === 2 ? 'step-4' : 'step-3',
                  v + '',
                  'signal ' + (v === s.slots ? 'high' : v <= s.slots / 3 ? 'low' : 'mid'),
                ),
              )
              .join(''),
        )
        .join('') +
      '</div><small>Columns show drift in slots per minute.</small></div>'
  } else if (s.rows) {
    const groups = [...s.rows, ...s.confirmation]
    const band = p.selected.band
    visual =
      '<div class="readout"><div class="tag">Failures · ' +
      esc(band) +
      '</div><div class="failure-grid"><b>List</b><b>Free</b><b>Cap ' +
      p.selected.limit +
      '</b><b>Lists</b>' +
      groups
        .map(
          (row) =>
            '<span>' +
            row.n +
            ' items · ' +
            row.capacity +
            ' kg</span><span>' +
            row.free +
            '</span>' +
            proof(
              row.n === 6 ? 'step-3' : 'step-6',
              row.tight + '',
              'signal ' + (row.tight > row.free ? 'low' : 'high'),
            ) +
            '<span>' +
            row.total.toLocaleString('en-US') +
            '</span>',
        )
        .join('') +
      '</div><small>Free means no limit on the number of items.' +
      (band === '≤2 loads' ? ' Total weight is at most twice capacity.' : '') +
      '</small></div>'
  }
  const display = (x) => esc(Array.isArray(x) ? x.join(' / ') : x)
  const ordered = [p.selected, ...p.tests.filter((t) => t.label !== p.selected.label)]
  if (s.timing)
    more +=
      '<p>The detector is perfect on contact in this simulation. Weak sensitivity and changes in event frequency are outside its scope.</p>'
  more +=
    '<h2>Before the test</h2><p class="tag">' +
    proof('step-2', esc(p.at.replace('T', ' ').slice(0, 19)) + ' UTC · Local prediction') +
    '</p><p><b>' +
    esc(p.claim) +
    '</b></p><p>' +
    esc(p.mechanism) +
    ' ' +
    esc(p.link.assumption) +
    '</p>' +
    '<div class="forecast-table"><table><caption>' +
    esc(p.unit) +
    '</caption><thead><tr><th>Test</th>' +
    p.rivals.map((x) => '<th>' + esc(x) + '</th>').join('') +
    '</tr></thead><tbody>' +
    ordered
      .slice(0, 3)
      .map(
        (t) =>
          '<tr><th>' +
          esc(t.label) +
          '</th><td>' +
          display(t.predicted) +
          '</td><td>' +
          display(t.ordinary) +
          '</td><td>' +
          display(t.artifact) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>' +
    '<p>' +
    proof('step-2', 'Inspect all ' + p.tests.length + ' tests and the stopping rule') +
    '</p><p>' +
    esc(p.defeat) +
    '</p>'
  if (p.modelSuggestions)
    more +=
      '<details><summary>Local model suggestions · unverified</summary><p>' +
      Object.entries(p.modelSuggestions)
        .map(([k, v]) => esc(k) + ' · ' + esc(v))
        .join('<br>') +
      '</p><p>Only the measurable comparisons above were evaluated.</p></details>'
  more += '<p>' + proof('step-1', 'Open the development measurements') + '</p>'
  more +=
    '<h2>The deciding experiment</h2><p>' +
    esc(p.control) +
    ' ' +
    esc(p.check) +
    '</p><p>' +
    proof('step-3', esc(s.summary)) +
    '</p><p>' +
    proof('step-4', esc(s.boundary)) +
    '</p>'
  if (s.timing)
    more +=
      '<p>The fixed-timing and total-hit rivals both missed the moving schedule’s detection counts. They agree with each other on these two comparisons.</p>'
  else if (p.contributes)
    more +=
      '<p>The pooled comparison does not distinguish the two weight groups. ' +
      esc(p.direct) +
      '</p>'
  if (s.revision)
    more +=
      '<h2>Where the prediction broke</h2><p>' +
      esc(s.revision.reason) +
      '</p><p class="tag">' +
      proof(
        'step-5',
        esc(s.revision.at.slice(0, 19).replace('T', ' ')) + ' UTC · Revised prediction',
      ) +
      '</p><p>' +
      esc(s.revision.claim) +
      '</p><p><b>' +
      (s.revisionPassed ? 'Confirmed' : 'Contradicted') +
      ' in the finite test.</b> ' +
      proof('step-6', esc(s.followNote)) +
      '</p>'
  more +=
    '<details><summary>Originality · ' +
    esc(s.originality) +
    '</summary><p>' +
    esc(p.link.closest) +
    ' ' +
    esc(p.link.search.unavailable) +
    '</p><p>' +
    proof('step-2', 'Inspect search terms and candidate sources') +
    '</p></details>'
  return { visual, more }
}
function rideClock(profile) {
  if (!profile.pattern) return '<p>Daily comparison unavailable.</p>'
  const [weekday, weekend] = profile.groups
  const shares = ({ counts, total }) => counts.map((n) => (100 * n) / total)
  const lines = [shares(weekday), shares(weekend)]
  const max = Math.ceil(Math.max(...lines.flat()) / 4) * 4
  const x = (h) => 52 + 18 * h,
    y = (v) => 205 - (174 * v) / max
  const colors = ['#08665f', '#ab431b']
  return (
    '<div class="ride-clock"><b>Weekdays</b><b>Weekends</b></div>' +
    '<svg viewBox="0 0 490 251" role="img" aria-label="Hourly share of rentals on weekdays and weekends. The table below gives the exact counts.">' +
    [0, max / 2, max]
      .map(
        (v) =>
          '<path stroke="#d2ddd8" d="M52 ' +
          y(v) +
          'H466"/><text x="44" y="' +
          (y(v) + 6) +
          '" text-anchor="end">' +
          v +
          '%</text>',
      )
      .join('') +
    [0, 6, 12, 18, 23]
      .map((h) => '<text x="' + x(h) + '" y="233" text-anchor="middle">' + h + 'h</text>')
      .join('') +
    lines
      .map(
        (line, i) =>
          '<polyline fill="none" stroke="' +
          colors[i] +
          '" stroke-width="4" stroke-linejoin="round" ' +
          (i ? 'stroke-dasharray="8 4" ' : '') +
          'points="' +
          line.map((v, h) => x(h) + ',' + y(v)).join(' ') +
          '"/>',
      )
      .join('') +
    '</svg>'
  )
}
function cityEvidence(s) {
  const { profile, repeats } = s.decision.artifact.city
  const [wd, we] = profile.groups
  return (
    '<h2>How Seoul adapted to more riders</h2><p>' +
    esc(s.growth) +
    ' ' +
    proof('city-reports', 'Check the figures') +
    '</p>' +
    '<p>Growth brought a new problem. Around Gwanghwamun Station, rentals and returns concentrate at a few stops. Seoul reports adjusting station placement to help people find bikes. The city also introduced a three-hour pass for longer rides along the Han River and through parks.</p>' +
    '<p>Seoul Metropolitan Government · <a target="_blank" rel="noreferrer" href="https://english.seoul.go.kr/using-public-bike-becomes-much-easier/">Early service figures</a> · <a target="_blank" rel="noreferrer" href="https://english.seoul.go.kr/ttareungi-hits-250-million-riders-in-ten-years-as-new-3-hour-pass-launches/">Ten years of Ttareungi</a></p>' +
    '<h2>Do extra weekdays explain the gap?</h2><p>We counted ' +
    wd.total.toLocaleString('en-US') +
    ' weekday rentals and ' +
    we.total.toLocaleString('en-US') +
    ' weekend rentals. Each line divides hourly counts by its own total. Holidays stay on their calendar days. ' +
    esc(s.turn) +
    '</p>' +
    (profile.excluded.length
      ? '<p>Dates without 24 confirmed operating hours were left out of the daily chart. ' +
        esc(profile.excluded.join(', ')) +
        '</p>'
      : '') +
    (repeats === null
      ? ''
      : '<p><b>' +
        (repeats
          ? 'Both timing differences repeated.'
          : 'The earlier timing pattern failed to repeat.') +
        '</b> This compares the directions of the two differences with the earlier log.</p>') +
    '<details class="advanced"><summary>See hourly counts and daily checks</summary><table class="contrast"><caption>Rentals by hour on fully open days</caption><thead><tr><th>Hour</th><th>Weekday</th><th>Weekend</th></tr></thead><tbody>' +
    wd.counts
      .map(
        (n, h) =>
          '<tr><th scope="row">' +
          h +
          ':00</th><td>' +
          n +
          '</td><td>' +
          we.counts[h] +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>' +
    '<p>Omitted date · both differences kept their direction</p>' +
    profile.checks
      .map(
        (x) =>
          '<div>' +
          esc(x.date) +
          ' · ' +
          (x.pattern ? (x.agrees ? 'Yes' : 'No') : 'Unresolved') +
          '</div>',
      )
      .join('') +
    '</details>' +
    '<h2>Did use change from one week to the next?</h2><p>' +
    esc(s.weekly) +
    '</p>'
  )
}
// The mountain illustration is decorative. Only the plots below encode data.
const ridge =
  '<svg class="ridge" aria-hidden="true" viewBox="0 0 340 170" preserveAspectRatio="xMaxYMax meet"><circle cx="222" cy="89" r="59" fill="#ffc479"/><path fill="#ffdc9f" d="M109 57l66-4 111 5zm89 28 96-5 45 5z"/><path fill="#89bfaf" d="M0 161l94-60 41 16 55-47 31 37 44-29 75 53v39H0Z"/><path fill="#fff3cc" d="m145 108 45-38 31 37-27-15-5 7-5-10z"/><path fill="#427f76" d="M0 170l113-41 39 11 56-23 38 10 94-70v113Z"/><path fill="#143f40" d="M48 170l118-15 60-18 27 3 87-39v69Z"/><path stroke="#143f40" stroke-width="2" fill="none" d="M240 49q7 0 9 5 2-5 9-5m-40 16q5 0 7 4 3-4 8-4"/></svg>'

function bars(rows, max) {
  return rows
    .map(
      ({ name, amount, description }) =>
        '<div class="report-bar"><span>' +
        esc(name) +
        '</span><svg viewBox="0 0 240 14" preserveAspectRatio="none" aria-hidden="true"><rect width="240" height="14" rx="3" fill="#e2ebe5"/><rect width="' +
        ((240 * amount) / max).toFixed(2) +
        '" height="14" rx="3" fill="#087267"/></svg><b>' +
        esc(description) +
        '</b></div>',
    )
    .join('')
}
function measurements(chart) {
  if (chart.rows) {
    return (
      '<figure class="report-measures"><h3>' +
      (chart.projected ? 'Projected ' : 'Reported ') +
      (chart.change ? 'change' : 'comparison') +
      ' [' +
      (chart.index + 1) +
      ']</h3>' +
      bars(
        chart.rows.map((row) => ({
          name: row.name,
          amount: row.amount,
          description: row.label,
        })),
        Math.max(...chart.rows.map((r) => r.amount)),
      ) +
      '<figcaption>' +
      esc(chart.text) +
      '</figcaption></figure>'
    )
  }
  if (!chart.figures.length) return ''
  return (
    '<figure class="report-measures"><h3>Figures in context</h3><div class="report-numbers">' +
    chart.figures
      .map(
        (f) =>
          '<div><b>' +
          esc(f.number) +
          '</b><small>' +
          esc(f.label) +
          (f.projected ? ' · Scenario' : '') +
          ' [' +
          (f.index + 1) +
          ']</small></div>',
      )
      .join('') +
    '</div><figcaption>Each value belongs to its own study. Read the matching passage below for the conditions and units.</figcaption></figure>'
  )
}
function sourceLink(source, index) {
  const ref = source.locator.split(' · ')[0]
  const link =
    /^(?:openalex\.org\/W\d+|europepmc\.org\/articles\/PMC\d+|en\.wikipedia\.org\/w\/index\.php\?oldid=\d+)$/.test(
      ref,
    )
  const credit = '[' + (index + 1) + '] ' + esc(source.label)
  return link
    ? '<a rel="noopener noreferrer" target="_blank" href="https://' +
        esc(ref) +
        '">' +
        credit +
        ' ↗</a>'
    : credit
}
function planPage(brief, heading) {
  return (
    '<section class="research-brief" aria-label="Research plan"><div class="report-cover">' +
    ridge +
    '<div class="report-kicker">OpenExplora · Research plan</div><' +
    heading +
    '>' +
    esc(brief.question) +
    '</' +
    heading +
    '><div class="report-mode">No verified extracts</div></div>' +
    '<section class="report-evidence"><h2>How to investigate this question</h2><p class="research-answer">' +
    esc(brief.outline.test) +
    '</p><p>The search returned no usable evidence. The question remains open. This is a proposed investigation.</p>' +
    '<figure class="report-measures"><h3>Proposed comparison</h3><div class="report-flow"><b>Baseline</b><span aria-hidden="true">→</span><b>Matched observations</b><span aria-hidden="true">→</span><b>Independent check</b></div><figcaption>Use the same definition, time window and unit for each observation. Keep missing values separate from measured zeros.</figcaption></figure>' +
    '<h2>Evidence to collect</h2><ol><li>Identify a dated primary observation. Record the source, method, population and measurement unit.</li><li>Find a second account with an independent origin. Check whether both accounts use the same baseline.</li><li>Look for an exception. Keep a separate record of observations that contradict the proposed explanation.</li></ol></section>' +
    '<section class="report-checks"><h2>What could change the answer?</h2><p>' +
    esc(brief.outline.challenge) +
    '</p></section>' +
    '<section class="report-references"><h2>When to draw a conclusion</h2><p>Check how much the result changes if you remove the strongest observation. If the conclusion reverses, report both outcomes and identify the missing evidence before generalizing.</p></section></section>'
  )
}
export function briefHTML(brief, preview = true) {
  if (!brief) return ''
  if (brief.observations) {
    const h = preview ? 'h3' : 'h1'
    const records = brief.sources
      .map((s, i) => {
        const url = recordURL(s.locator)
        const cell = (x) => {
          const value = String(x),
            href = value.startsWith('https://') && recordURL(value.slice(8))
          return (
            '<td style="overflow-wrap:anywhere">' +
            (href
              ? '<a href="' +
                esc(href) +
                '" target="_blank" rel="noopener noreferrer">' +
                esc(value) +
                '</a>'
              : esc(value)) +
            '</td>'
          )
        }
        const rows = JSON.parse(s.text)
          .map((row) => '<tr>' + row.map(cell).join('') + '</tr>')
          .join('')
        const name = esc(s.label)
        return (
          '<section><h3>[' +
          (i + 1) +
          '] ' +
          (url
            ? '<a href="' +
              esc(url) +
              '" target="_blank" rel="noopener noreferrer">' +
              name +
              ' ↗</a>'
            : name) +
          '</h3><p style="overflow-wrap:anywhere">' +
          esc(s.locator) +
          '</p><details><summary>Inspect saved rows</summary><div style="overflow:auto"><table><tbody>' +
          rows +
          '</tbody></table></div></details></section>'
        )
      })
      .join('')
    return (
      '<section class="research-brief" aria-label="Research report"><div class="report-cover">' +
      ridge +
      '<div class="report-kicker">Deep dive · measured comparison</div><' +
      h +
      '>' +
      esc(brief.question) +
      '</' +
      h +
      '></div><section class="report-conclusion"><h2>Answer in brief</h2><p class="research-answer">' +
      esc(brief.answer) +
      '</p>' +
      brief.paragraphs.map((t) => '<p>' + esc(t) + '</p>').join('') +
      '</section><section class="report-evidence"><h2>How the numbers compare</h2><ul>' +
      brief.observations.map((t) => '<li>' + esc(t) + '</li>').join('') +
      '</ul></section><section class="report-checks"><h2>What still needs checking</h2><p>' +
      esc(brief.action) +
      '</p></section><section class="report-references"><h2>Sources and method</h2><p>' +
      brief.count +
      ' input rows. The calculations use the saved rows below. Open the publisher records to check their provenance.</p>' +
      records +
      '</section></section>'
    )
  }
  if (brief.outline) return planPage(brief, preview ? 'h3' : 'h1')
  const { findings, comparison, answer, paragraphs, coverage, sources, abstracts, checks } = brief
  const total = sources.length
  const heading = preview ? 'h3' : 'h1'
  const count = total + (total === 1 ? ' source' : ' sources')
  const mode = brief.depth === 'deep' ? 'Deep dive' : 'Quick check'
  const rows = coverage.map((c) => ({
    name: c.label,
    amount: c.refs.length,
    description: c.refs.length + ' / ' + total,
  }))
  return (
    '<section class="research-brief" aria-label="Research report"><div class="report-cover">' +
    ridge +
    '<div class="report-kicker">OpenExplora · Research report</div><' +
    heading +
    '>' +
    esc(brief.question) +
    '</' +
    heading +
    '><div class="report-mode">' +
    mode +
    ' · ' +
    count +
    '</div></div>' +
    '<div class="report-grid"><section class="report-conclusion"><h2>Answer in brief</h2><p class="research-answer">' +
    esc(answer) +
    '</p>' +
    paragraphs.map((t) => '<p>' + esc(t) + '</p>').join('') +
    '</section>' +
    '<figure class="report-coverage"><h3>What the sources cover</h3>' +
    bars(rows, total) +
    '<figcaption>Extracts mentioning each topic, out of ' +
    total +
    '. Topics can overlap. Source counts alone cannot show agreement.</figcaption>' +
    '<div class="report-strip" aria-hidden="true">' +
    sources
      .map(
        (s) =>
          '<i class="' + (s.kind === 'Research abstract' ? 'abstract' : 'reference') + '"></i>',
      )
      .join('') +
    '</div><small>' +
    abstracts +
    ' research ' +
    (abstracts === 1 ? 'abstract' : 'abstracts') +
    ' · ' +
    (total - abstracts) +
    ' other ' +
    (total - abstracts === 1 ? 'source' : 'sources') +
    '</small></figure></div>' +
    measurements(brief.measurements) +
    '<section class="report-evidence"><h2>' +
    (findings.length
      ? 'What the evidence shows'
      : brief.leads?.length
        ? 'Related passages to check'
        : 'Evidence gap') +
    '</h2>' +
    (findings.length
      ? ''
      : brief.leads?.length
        ? '<p>These passages cover only part of the question. They are excluded from the answer and charts.</p>'
        : '<p>No passage supported a finding on the requested terms. See Sources and method for the records checked.</p>') +
    (comparison ? '<p>' + esc(comparison) + '</p>' : '') +
    (findings.length ? findings : brief.leads || [])
      .map(
        ({ index, label, text, source, projected, setting }) =>
          '<section class="report-finding"><div><strong>' +
          esc(label) +
          '</strong>' +
          (projected ? '<small>Scenario or projection</small>' : '') +
          '</div><div><blockquote>“' +
          esc(text) +
          '”</blockquote>' +
          (setting
            ? '<details><summary>Study context</summary><p>“' + esc(setting) + '”</p></details>'
            : '') +
          sourceLink(source, index) +
          '</div></section>',
      )
      .join('') +
    '</section>' +
    '<section class="report-checks"><h2>What still needs checking</h2><ol>' +
    checks.map((t) => '<li>' + esc(t) + '</li>').join('') +
    '</ol></section>' +
    '<section class="report-references"><h2>Sources and method</h2><p>This report draws on ' +
    count +
    '. The search ranks relevant passages, removes repeated extracts and keeps the original wording of findings. The selection may omit conflicting results. Verification checks the saved record. See the original studies for full methods and limitations.</p>' +
    '<ul>' +
    sources.map((s, i) => '<li>' + sourceLink(s, i) + '</li>').join('') +
    '</ul></section></section>'
  )
}
export function story(s, c = null, canFork = false) {
  if (s.brief)
    return (
      '<article class="story review">' +
      briefHTML(s.brief, false) +
      '<div class="no-print report-links">' +
      s.exhibits
        .slice(0, 3)
        .map((e) => proof(e.id, 'Inspect ' + esc(e.name)))
        .join(' · ') +
      '</div>' +
      sensitivity(c, canFork) +
      '</article>'
    )
  const pack = s.type === 'packing',
    solar = s.type === 'solar',
    bench = s.type === 'retrieval'
  const label = pack
    ? 'Packing proof'
    : solar
      ? 'Rooftop solar · example'
      : bench
        ? 'Citation experiment'
        : s.type === 'table'
          ? 'Measured comparison'
          : 'Evidence review'
  const quote = s.quote
    ? proof(
        s.quoteId || 'clip',
        '<small>' +
          esc(s.time) +
          ' · ' +
          (solar
            ? 'Fixture transcript'
            : s.type === 'research'
              ? 'Reported claim'
              : 'Source statement') +
          '</small><br>“' +
          esc(s.quote) +
          '”',
        'quote',
      )
    : ''
  const head =
    '<div class="opening"><span class="tag">' +
    esc(s.label || label) +
    '</span><p class="context">' +
    esc(s.question) +
    '</p><h1>' +
    esc(s.title) +
    '</h1>' +
    quote +
    '<p>' +
    esc(s.lead) +
    '</p>' +
    (s.decision ? '<p class="boundary">' + esc(s.decision.limitation) + '</p>' : '') +
    '</div>'
  let visual = '',
    more = ''
  if (s.type === 'discovery') {
    ;({ visual, more } = discoveryView(s))
  } else if (s.type === 'research') {
    visual = s.analysis.current ? revision(s) : ''
    more = lineage(s)
  } else if (s.type === 'classifier') {
    const label = (x) =>
      esc(x.label) + ' · row ' + x.row + (x.ties > 1 ? ' (' + x.ties + ' tied)' : '')
    visual =
      '<div class="hour-scroll" tabindex="0" role="region" aria-label="Test predictions"><table class="contrast"><caption>Predicted classes and nearest training rows</caption><thead><tr><th>ID</th><th>First two</th><th>All</th></tr></thead><tbody>' +
      s.decision.artifact.predictions
        .map(
          (x) =>
            '<tr><th scope="row">' +
            esc(x.sample) +
            '</th><td>' +
            label(x.first) +
            '</td><td>' +
            label(x.all) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>'
    more =
      '<p>' +
      proof('train', 'Inspect training rows') +
      ' · ' +
      proof('test', 'Inspect test samples') +
      '</p>'
  } else if (s.type === 'coverage') {
    const a = s.decision.artifact
    const top = Math.max(1, ...a.raw, ...a.paired)
    const chart = (label, values, change) =>
      '<div class="hour-chart"><h3>' +
      label +
      ' <span>' +
      esc(change) +
      '</span></h3>' +
      values
        .map(
          (n, i) =>
            '<div>Week ' +
            (i + 1) +
            '<span><i style="width:' +
            (100 * n) / top +
            '%"></i></span><b>' +
            n.toLocaleString('en-US') +
            '</b></div>',
        )
        .join('') +
      '</div>'
    visual =
      chart('All selected hours', a.raw, a.change) + chart('Matched hours', a.paired, a.adjusted)
    more =
      '<h2>What changed the comparison?</h2><p>' +
      (a.closed.length
        ? 'The service was marked closed during selected hours on ' +
          esc(a.closed.join(', ')) +
          '. Each closure also removes its partner in the other week.'
        : 'No selected hours were marked closed.') +
      ' A zero during service still counts. ' +
      proof('hours-0', 'Inspect the hourly log') +
      '</p>' +
      (a.prediction
        ? '<h2>Did the prediction hold?</h2><p>The earlier period starting ' +
          esc(a.prediction.from) +
          ' ' +
          (a.prediction.reversal ? 'reversed' : 'did not reverse') +
          ' direction after matching. ' +
          proof('hours-1', 'Inspect the earlier log') +
          '. ' +
          (a.transfer === null
            ? 'The new evidence is inconclusive.'
            : a.transfer
              ? 'The pattern repeated.'
              : 'The prediction failed. A different distribution of closures can change which hours survive.') +
          '</p>'
        : '') +
      '<details class="advanced"><summary>Inspect all ' +
      a.eligible +
      ' hour pairs</summary><div class="hour-scroll" tabindex="0" role="region" aria-label="Paired hours"><table class="contrast"><caption>Week one and seven days later · local time</caption><thead><tr><th>Hour</th><th>First</th><th>Second</th><th>Kept</th></tr></thead><tbody>' +
      a.slots
        .map(
          (x) =>
            '<tr><th scope="row">' +
            esc(x.a.date) +
            ' ' +
            x.a.h +
            ':00</th><td>' +
            x.a.n +
            ' · ' +
            esc(x.a.flag) +
            '</td><td>' +
            x.b.n +
            ' · ' +
            esc(x.b.flag) +
            '</td><td>' +
            (x.keep ? 'Yes' : 'No') +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div></details>' +
      (a.study
        ? '<p><a href="https://doi.org/10.24432/C5F62R" target="_blank" rel="noreferrer">Seoul Bike Sharing Demand · S. Easwaramoorthy (2020), UCI</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Four fields selected, dates standardized and hours paired.</p>'
        : '')
    if (a.city) {
      more =
        cityEvidence(s) +
        visual +
        more +
        '<h2>What would show a change in travel habits?</h2><p>Ask riders which journey each rental replaced. Compare car trips near new stations with similar neighborhoods still waiting for stations, before and after opening.</p>'
      visual = rideClock(a.city.profile)
    }
  } else if (s.type === 'register') {
    const a = s.decision.artifact
    visual =
      '<h2>How the denominator changes</h2>' +
      s.decision.comparison
        .map(([k, v]) => '<p><b>' + esc(k) + '</b> · ' + esc(v) + '</p>')
        .join('')
    more =
      '<p>' +
      esc(s.caption) +
      '</p>' +
      s.exhibits.map((x) => proof(x.id, esc(x.name + ' · ' + x.scope))).join(' · ')
  } else if (s.type === 'inquiry') {
    const a = s.decision.artifact
    const row = (i) => proof('review-' + i, esc(a.rows[i].id))
    visual =
      '<h2>' +
      proof('trial', a.closed ? 'Inspection order' : 'Suggested first check') +
      '</h2><ol>' +
      a.path
        .map(
          ({ i, y }, j) =>
            '<li>' +
            row(i) +
            ' · ' +
            esc(a.rows[i].title || a.head[1] + ' ' + a.rows[i].x[0]) +
            (y === null
              ? ' · awaiting review'
              : ' · ' +
                esc(a.head.at(-1)) +
                ' ' +
                y +
                ' · ' +
                fmt(a.all[a.rule].curve[j] * 100) +
                '% recovered') +
            (a.rows[i].text ? '<p>' + esc(a.rows[i].text) + '</p>' : '') +
            '</li>',
        )
        .join('') +
      '</ol>'
    more =
      '<h2>' +
      esc(s.turn) +
      '</h2>' +
      (a.closed
        ? '<p>' +
          esc(s.caption) +
          '</p><table class="contrast trial-scores"><thead><tr><th>Approach</th><th>Average</th><th>Final</th></tr></thead><tbody>' +
          a.all
            .map(
              (t, i) =>
                '<tr><td>' +
                esc(t.name) +
                (i === a.rule ? ' · trial' : '') +
                (i === a.baseline ? ' · default' : '') +
                '</td><td>' +
                fmt(t.reward * 100) +
                '%</td><td>' +
                fmt(t.curve.at(-1) * 100) +
                '%</td></tr>',
            )
            .join('') +
          '</tbody></table>'
        : '')
    if (a.targets.length)
      more +=
        '<h3>' +
        (a.kind === 'designs' ? 'Best trade-offs so far' : 'Positive reviews') +
        '</h3><ul>' +
        a.targets
          .map(
            (i) =>
              '<li>' +
              row(i) +
              (a.missed.includes(i) ? ' · missed' : '') +
              ' · ' +
              esc(
                a.rows[i].title ||
                  a.head[1] + ' ' + a.rows[i].x[0] + ' · ' + a.head.at(-1) + ' ' + a.answers[i],
              ) +
              '</li>',
          )
          .join('') +
        '</ul>'
  } else if (s.type === 'outlook') {
    const a = s.decision.artifact,
      rows = a.rows
    const values = rows.flatMap((x) => [x.actual, x.value, x.carry])
    const low = Math.min(...values),
      high = Math.max(...values)
    const y = (v) => 175 - (140 * (v - low)) / (high - low || 1)
    const x = (i) => 62 + 380 * (rows.length === 1 ? 0.5 : i / (rows.length - 1))
    const lines = [
      ['carry', '#697675', '2 5'],
      ['value', '#b35115', '6 4'],
      ['actual', '#00675f', 'none'],
    ]
    visual =
      '<svg viewBox="0 0 470 225" role="img" aria-label="Recorded values and one-step forecasts. Exact values are listed below." style="width:100%">' +
      [0, 0.5, 1]
        .map((t) => {
          const v = low + (high - low) * t
          return (
            '<path d="M60 ' +
            y(v) +
            'h390" stroke="#d8dbce"/><text x="54" y="' +
            (y(v) + 4) +
            '" font-size="12" text-anchor="end" fill="#324948">' +
            Number(v.toPrecision(3)) +
            '</text>'
          )
        })
        .join('') +
      lines
        .map(
          ([key, color, dash]) =>
            '<polyline points="' +
            rows.map((r, i) => [x(i), y(r[key])].join(',')).join(' ') +
            '" fill="none" stroke="' +
            color +
            '" stroke-width="2.6" stroke-dasharray="' +
            dash +
            '"/>' +
            rows
              .map(
                (r, i) =>
                  '<circle cx="' + x(i) + '" cy="' + y(r[key]) + '" r="2.6" fill="' + color + '"/>',
              )
              .join(''),
        )
        .join('') +
      '<text x="62" y="202" fill="#324948" font-size="13">' +
      (a.step === 6 ? 'Hour ' : 'Year ') +
      rows[0].at +
      '</text><text x="442" y="202" text-anchor="end" fill="#324948" font-size="13">' +
      rows.at(-1).at +
      '</text></svg>' +
      '<small><b style="color:#00675f">━ Observed</b>　<b style="color:#a84a20">┅ Predicted</b>　┈ Previous</small>'
    more =
      '<h2>Check the predictions</h2><p>' +
      proof('forecast', 'Inspect the first ten readings') +
      '. A lower Brier score means the probabilities came closer to the observed outcomes. An unchanged reading counts as no increase.</p><details><summary>All ' +
      a.count +
      ' predictions</summary><table class="contrast"><thead><tr><th>' +
      (a.step === 6 ? 'Hour' : 'Year') +
      '</th><th>Predicted</th><th>Observed</th><th>Rise</th></tr></thead><tbody>' +
      rows
        .map(
          (v, i) =>
            '<tr><th>' +
            proof('point-' + i, v.at) +
            '</th><td>' +
            Number(v.value.toPrecision(5)) +
            '</td><td>' +
            Number(v.actual.toPrecision(5)) +
            '</td><td>' +
            Math.round(v.increase * 100) +
            '%</td></tr>',
        )
        .join('') +
      '</tbody></table></details>'
    if (a.feedback) {
      const { scores, next } = a.feedback
      const names = {
        carry: 'Last reading',
        shipped: 'Specialist',
        threeDeltas: 'Three changes in one direction',
        seasonal: 'Yesterday',
        uniform: 'Equal weights',
        fixed: 'Fixed learning rate',
        recursive: 'Adaptive rates',
      }
      const n = (v) => Number(v.toPrecision(4))
      const best = (j) => Object.keys(scores).sort((a, b) => scores[a][j] - scores[b][j])[0]
      const winners = (j) =>
        Object.keys(scores)
          .filter((k) => scores[k][j] === scores[best(j)][j])
          .map((k) => names[k])
          .join(', ')
      const scoreCell = (v, j) =>
        '<td' + (v === scores[best(j)][j] ? ' class="lowest"' : '') + '>' + n(v) + '</td>'
      more +=
        '<details class="feedback-trial"><summary>Did learning from earlier misses help?</summary><p>Lowest value loss · ' +
        winners(0) +
        '<br>Lowest direction loss · ' +
        winners(1) +
        '</p><table class="contrast trial-scores"><thead><tr><th>Trial</th><th>Scaled error</th><th>Brier</th></tr></thead><tbody>' +
        Object.entries(scores)
          .map(
            ([k, [v, b]]) =>
              '<tr><th>' + names[k] + '</th>' + scoreCell(v, 0) + scoreCell(b, 1) + '</tr>',
          )
          .join('') +
        '</tbody></table><p>Lower scores are better. Each error is divided by itself plus the mean absolute change over the prior ten readings. An exact hit scores zero. The adaptive trial updates after each observation and resets with each series.</p><p>Next trial estimate · ' +
        n(next.value) +
        ' ' +
        esc(a.unit) +
        ' · ' +
        Math.round(next.increase * 100) +
        '% chance of a rise. Check it against a new reading before relying on it.</p></details>'
    }
  } else if (s.type === 'transit') {
    const values = s.flux.flatMap((x) => [x.target, x.control])
    const min = Math.floor(Math.min(...values, 99)),
      max = Math.ceil(Math.max(...values, 100))
    visual =
      '<div class="lightcurve">' +
      ['target', 'control']
        .map(
          (key, j) =>
            '<b>' +
            (j ? 'Comparison star' : 'Target star') +
            '</b><div class="spread"><small>' +
            min +
            '–' +
            max +
            '% brightness</small><small>Day 1–' +
            s.flux.length +
            '</small></div><div class="nights">' +
            s.flux
              .map((x) =>
                proof(
                  'night-' + x.day,
                  '<span style="bottom:' +
                    (100 * (x[key] - min)) / (max - min) +
                    '%"></span><small>' +
                    x.day +
                    '</small>',
                  'night ' + (x.day > s.cut ? 'reserved ' : '') + (x[key] < 99 ? 'dip' : ''),
                ),
              )
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>'
    more = '<h2>Could we predict the next dip?</h2><p>' + proof('forecast', esc(s.turn)) + '</p>'
  } else if (s.type === 'matched') {
    visual =
      '<b>' +
      esc(s.unit) +
      '</b><div class="score"><div class="scores"><b>Sample</b><b>' +
      esc(s.groups[0]) +
      '</b><b>' +
      esc(s.groups[1]) +
      '</b><b>Gap</b></div>' +
      s.comparisons
        .map((c, i) =>
          proof(
            'match-' + i,
            '<span>' +
              esc(c.name) +
              '</span>' +
              c.stats.map((t) => '<span>' + fmt(t.mean) + '</span>').join('') +
              '<b>' +
              (c.delta > 0 ? '+' : '') +
              fmt(c.delta) +
              '</b>',
            'scores',
          ),
        )
        .join('') +
      '</div>'
    more = '<h2>What matching reveals</h2><p>' + esc(s.turn) + '</p>'
  } else if (pack) {
    visual =
      '<div class="spread"><b>' +
      s.capacity +
      ' kg per box</b><small>' +
      (s.limit === 10 ? 'No extra item limit' : s.limit + ' items maximum') +
      '</small></div>' +
      bins(s)
    more =
      '<h2>Why the minimum holds</h2><p>' +
      proof('minimum', esc(s.proof)) +
      '</p><p>' +
      proof('search', esc(s.scope)) +
      '</p>'
  } else if (s.days) {
    visual = chart(s)
    more =
      '<h2>Look past the averages</h2><p>' +
      (s.compare
        ? 'One cloudy day produced ' +
          proof('row-' + s.compare[0].row, s.compare[0].value + ' kWh') +
          ', more than the ' +
          proof('row-' + s.compare[1].row, s.compare[1].value + ' kWh') +
          ' recorded on a clear day.'
        : proof('means', esc(s.turn))) +
      '</p>'
  } else if (bench) {
    visual = score(s)
    more =
      '<h2>Where the test changed</h2><p>' +
      proof('score-1', esc(s.turn)) +
      '</p>' +
      (s.missing
        ? proof(
            'lost',
            '<small>Omitted · ' +
              esc(s.missing.q) +
              ' · ' +
              s.missing.id +
              '</small><br>' +
              esc(s.missing.context) +
              '<br>“' +
              esc(s.missing.text) +
              '”',
            'quote',
          )
        : '')
  } else if (s.type === 'null') {
    more = '<p>' + proof('search', esc(s.turn)) + '</p>'
  } else if (s.exhibits.length)
    visual = s.exhibits
      .slice(0, s.exhibits[0].id === 'reading' ? 2 : 3)
      .map((e) =>
        proof(
          e.id,
          '<small>' + esc(e.name) + ' · ' + esc(e.location) + '</small><br>' + esc(e.body),
          'quote',
        ),
      )
      .join('')
  if (s.type === 'figure') {
    const raw = atob(s.plane)
    let path = ''
    for (let i = 0; i < raw.length; i++) {
      if (raw.charCodeAt(i) >= 96) continue
      const start = i
      while ((i + 1) % 128 && raw.charCodeAt(i + 1) < 96) i++
      const n = i - start + 1
      path += 'M' + (start % 128) + ' ' + Math.floor(start / 128) + 'h' + n + 'v1h-' + n + 'Z'
    }
    visual =
      '<svg role="img" aria-label="' +
      esc(s.caption) +
      '" viewBox="0 0 128 128" style="display:block;max-width:320px;margin:auto;background:white"><path fill="#063e42" d="' +
      path +
      '"/><path d="M64 0V128" stroke="#aaa" stroke-width=".3"/></svg>' +
      proof('region', 'Inspect this measurement')
  }
  if (s.decision) {
    const d = s.decision
    if (d.comparison.length) {
      const table =
        '<table class="contrast"><caption>' +
        esc(d.problem.outcome) +
        '</caption><tbody>' +
        d.comparison
          .map(
            ([label, value]) =>
              '<tr><th scope="row">' + esc(label) + '</th><td>' + esc(value) + '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      if (s.type === 'procedure') {
        visual = table
      }
      if (s.type === 'handling') {
        visual = table
        more =
          '<p>' +
          d.artifact.totals.rows
            .map((x) => proof('cost-' + x.capacity, esc(x.capacity + ' kg · inspect one order')))
            .join(' · ') +
          '</p>'
      } else if (s.type !== 'procedure') more = table + more
    }
    if (s.type === 'procedure') {
      const a = d.artifact
      visual = d.comparison.length ? visual : '<p class="boundary">' + esc(a.details) + '</p>'
      more = '<h2>What decided it</h2><p>' + esc(a.details) + '</p>'
      if (a.results)
        more += a.results
          .map(
            (x) =>
              '<details class="advanced"><summary>' +
              esc(x.cost + ' min · ' + (x.grouped ? 'group' : 'interleave')) +
              '</summary>' +
              x.options
                .map(
                  (o, i) =>
                    '<h3>' +
                    ['Listed', 'Best grouped', 'Best unrestricted'][i] +
                    '</h3><table class="contrast"><thead><tr><th>Key</th><th>Finish</th><th>Due</th><th>Result</th></tr></thead><tbody>' +
                    o.timeline
                      .map(
                        (y) =>
                          '<tr><th scope="row">' +
                          esc(y.key) +
                          '</th><td>' +
                          esc(y.finish) +
                          '</td><td>' +
                          esc(y.due) +
                          '</td><td>' +
                          (y.late ? 'Late' : 'Met') +
                          '</td></tr>',
                      )
                      .join('') +
                    '</tbody></table>',
                )
                .join('') +
              '</details>',
          )
          .join('')
      more +=
        '<div class="origins">' +
        s.exhibits.map((e) => proof(e.id, esc(e.name), 'quote')).join('') +
        '</div>'
    }
    if (s.bridge)
      more =
        '<h2>How the connection was made</h2><p>' +
        esc(s.bridge.reason) +
        '</p><p>' +
        esc(s.bridge.next) +
        '</p>' +
        more
    more =
      '<div class="apply"><b>' +
      esc(d.artifact.type) +
      '</b><p>' +
      esc(s.action) +
      '</p></div>' +
      more
  }
  if (s.continuity) {
    const t = s.continuity
    more =
      '<h2>What changed</h2><p>' +
      esc(t.reason) +
      '</p><p>' +
      esc(t.claim) +
      ' <b>' +
      esc(t.forecast) +
      '</b></p><p>' +
      esc(t.method) +
      '</p><div class="origins">' +
      t.links
        .map((x) => proof(x.id, '<small>' + esc(x.kind) + '</small><br>' + esc(x.label), 'quote'))
        .join('') +
      '</div><p>' +
      proof('assembly', 'Inspect the join and row identities') +
      '</p>' +
      more
  }
  return (
    '<article class="story ' +
    s.type +
    '"><section class="lead ' +
    (!visual ? 'solo' : '') +
    '">' +
    head +
    (visual
      ? '<figure id="exhibit">' +
        visual +
        '<figcaption>' +
        (s.type === 'research'
          ? proof('current', esc(s.caption))
          : s.days
            ? proof('means', esc(s.caption))
            : esc(s.caption)) +
        '</figcaption></figure>'
      : '') +
    '</section><div class="prose">' +
    more +
    (s.cues.length
      ? player(s).replace(
          'id="sequence"',
          'id="sequence" data-timing="[' + s.cues.map((c) => c.seconds) + ']"',
        )
      : '') +
    sensitivity(c, canFork) +
    '<h2>' +
    (s.outline ? 'Evidence to collect' : s.decision ? 'How it was tested' : 'Next test') +
    '</h2><p>' +
    esc(
      s.outline
        ? 'Look for dated observations, a baseline and a second independent account. Record how each measurement was made.'
        : s.decision?.problem.check || s.action,
    ) +
    '</p></div></article>'
  )
}
async function reportAsset(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw Error('Missing report asset ' + path)
  return response.text()
}
const portableCSS = (styles) =>
  styles.replace(/@font-face\s*\{[^}]+\}/g, '').replace(/url\([^)]+\)/g, 'none')
async function reportStyles() {
  return (await Promise.all(['./style.css', './story.css'].map(reportAsset))).join('\n')
}
export async function previewReport(brief) {
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(brief.question) +
    '</title><style>' +
    portableCSS(await reportStyles()) +
    '</style><main class="reading"><article class="story review">' +
    briefHTML(brief, false) +
    '</article></main></html>'
  )
}
export async function report(s, r, one = null, c = null) {
  const [styles, image] = await Promise.all([
    reportStyles(),
    s.cues.length ? reportAsset('./brand/roof.svg') : '',
  ])
  return renderReport(s, r, one, c, styles, image)
}
export function renderReport(s, r, one, c, styles, image) {
  s = displayStory(r, s)
  const css = portableCSS(styles)
  const trail =
    '<section class="prose"><h2>Decision trail</h2><ol>' +
    r.steps.map((t) => '<li><b>' + esc(t.observation) + '</b> ' + esc(t.next) + '</li>').join('') +
    '</ol></section>'
  let html = one
    ? '<h1>' +
      esc(s.title) +
      '</h1><p>' +
      esc(s.question) +
      '</p><p>' +
      esc(s.lead) +
      '</p>' +
      evidence(one, s)
    : story(s, c)
        .replace(/<img [^>]+>/, () => image)
        .replace(
          /<button data-item="[^"]+"[^>]*style="([^"]+)">(.+?)<\/button>/g,
          '<span class="fixed-item" style="$1">$2</span>',
        ) +
      trail +
      s.exhibits.map((e) => evidence(e, s) + '<a href="#top">Back to the finding ↑</a>').join('')
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(s.title) +
    '</title><style>' +
    css +
    'body{font-family:system-ui,sans-serif}.no-print{display:none}.frame{display:grid}.frame svg{width:100%}.source{margin:32px 0}main{max-width:1100px}.fixed-item{background:#12685d;color:white;display:grid;place-content:center;text-align:center;border-right:2px solid white}.fixed-item small{color:white}.source:target{outline:2px solid #14645b;outline-offset:6px}.frame svg{max-height:280px}</style><main id="top" class="reading"><p>OpenExplora · ' +
    esc(s.visibility) +
    ' · ' +
    esc(r.created) +
    '</p>' +
    html +
    (!one ? studyPanel(r) : '') +
    (!one && roleOf(r)
      ? '<section class="prose"><h2>Method</h2><p>' + esc(roleOf(r)) + '</p></section>'
      : '') +
    '<p>' +
    esc(s.rights) +
    '</p><p>Exploration ' +
    esc(r.id) +
    ' · ' +
    esc(r.evaluator) +
    '</p><p>Revision ' +
    esc(r.revision) +
    '</p></main></html>'
  )
}

// Same disclosure in Studio and the standalone HTML report. All text, including
// units and labels, comes from untrusted local material.
export function studyPanel(r) {
  const s = r.study
  if (!s || r.status !== 'complete') return ''
  const f = (x) => (x == null ? '—' : String(+x.toPrecision(5)))
  const list = (items) => '<ul>' + items.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>'
  const card = (name, content) =>
    '<details><summary>' + esc(name) + '</summary>' + content + '</details>'
  const a = s.sensitivity
  const detail = s.claims
    .map((c) => {
      const original = r.sources[c.source]
      const lines = original.text.split(/\r?\n/)
      const groups = Array.isArray(c.groups) ? c.groups : [c.groups]
      return card(
        c.metric + ' · ' + f(c.value) + ' ' + c.unit,
        '<p>' +
          esc(c.formula) +
          ' · ' +
          esc(original.label) +
          '</p>' +
          list(
            groups.map(
              (g) =>
                (g.name || g.window.join('–')) +
                ' · ' +
                g.n +
                ' included, ' +
                g.excluded.length +
                ' excluded' +
                (g.sum == null ? '' : ' · sum ' + g.sum),
            ),
          ) +
          '<small>Run ' +
          esc(c.run) +
          ' · ' +
          esc(original.sha256.slice(0, 16)) +
          ' · ' +
          esc(c.id) +
          '</small>' +
          card(
            'Original rows and calculation',
            '<pre>' +
              esc(lines.map((x, i) => i + 1 + '  ' + x).join('\n')) +
              '\n' +
              esc(JSON.stringify(c, null, 2)) +
              '</pre>',
          ),
      )
    })
    .join('')
  return (
    '<section class="research-note"><h2>What could change this result?</h2><p>' +
    esc(s.objection) +
    (s.conflicts.some((c) => c.type === 'missing spans')
      ? '</p><p>' + esc(s.conflicts.find((c) => c.type === 'missing spans').detail)
      : '') +
    '</p><p><strong>Next check</strong> · ' +
    esc(s.test) +
    '</p>' +
    (s.contract.brief ? '<p>Project note · ' + esc(s.contract.brief) + '</p>' : '') +
    (a?.groups
      ? '<p>' +
        esc(s.decision) +
        '</p>' +
        card(
          'Where the routing rule helped',
          '<p>Use the specialist after three changes in the same direction. Each choice uses earlier readings only. Mean absolute errors follow.</p>' +
            list(
              a.groups.map(
                (x) =>
                  x.name +
                  ' (' +
                  x.n +
                  ') · last reading ' +
                  f(x.carry) +
                  ' · specialist ' +
                  f(x.specialist) +
                  ' · routed ' +
                  f(x.routed),
              ),
            ) +
            '<p>Routed minus baseline, dropping one time block at a time · ' +
            esc(a.leaveBlockOut.map(f).join(', ') || 'Too few observations') +
            '</p>',
        )
      : '') +
    (detail ? card('Trace the numbers', detail) : '') +
    card(
      'Alternatives and conflicts',
      list(s.contract.hypotheses.map((h) => h.name + ' · ' + h.predict + ' ' + h.test)) +
        list(s.conflicts.map((c) => c.type + ' · ' + c.detail)) +
        (s.audit
          ? list(
              s.audit.tests.map(
                (t) => t.name + ' · ' + (t.percent == null ? t.status : f(t.percent) + '%'),
              ),
            )
          : ''),
    ) +
    card(
      'Research log · ' + s.stop,
      list(s.findings) +
        list(s.actions.map((x) => x.observed)) +
        (s.audit?.inspection?.log?.length
          ? card(
              'Inspection order',
              list(
                s.audit.inspection.log.map(
                  (x) => x.selected + ' · ' + x.observed + ' · ' + x.reason,
                ),
              ),
            )
          : '') +
        '<p>' +
        esc(
          s.actions.length +
            ' steps · ' +
            (s.budget.used / 1000).toFixed(2) +
            ' s recorded · ' +
            s.wake,
        ) +
        '</p>' +
        (s.audit ? list(s.audit.pool.map((x) => 'Source ' + (x.i + 1) + ' · ' + x.reason)) : '') +
        list(s.checks.map((c) => c.id + ' · ' + (c.present ? 'included' : 'missing'))),
    ) +
    '</section>'
  )
}
