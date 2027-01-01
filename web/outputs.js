import { displayStory } from './research-report.js'
import { roleOf } from './provenance.js'
// One signed scale for screen, print and the editable figure.
const clean = (x) =>
  String(x ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .toWellFormed()
const escape = (x) =>
  clean(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const show = (x) => (x && Math.abs(x) < 0.001 ? x.toExponential(2) : String(+x.toFixed(3)))
const md = (x) =>
  escape(x)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([\\`*_{}[\]()#|~])/g, '\\$1')
const table = (rows) =>
  rows
    .map((row) =>
      row
        .map((cell) => {
          if (typeof cell === 'number') return String(cell)
          const value = clean(cell)
            .replace(/[\r\n\t]/g, ' ')
            .replaceAll('"', '""')
          return '"' + (/^\s*[=+@-]/.test(value) ? "'" : '') + value + '"'
        })
        .join(','),
    )
    .join('\r\n') + '\r\n'
function scale(rows) {
  const values = rows.map((r) => r.value)
  const lo = Math.min(0, ...values),
    hi = Math.max(0, ...values),
    range = hi - lo || 1
  const zero = -lo / range
  return rows.map((row) => ({
    ...row,
    zero,
    left: Math.min(zero, (row.value - lo) / range),
    width: Math.abs(row.value) / range,
  }))
}
export function sensitivity(c, canFork = false) {
  if (!c) return ''
  return `<section id="challenge"><div class="tag">Challenge the finding</div><h2>${escape(c.question)}</h2>
 <p>${escape(c.summary)}</p><p class="how">${escape(c.method)}</p>
 <div class="trials">${scale(c.rows)
   .map(
     (x, i) => `<details name="trial" ${i === c.focus ? 'open' : ''}>
 <summary><span>${escape(x.label)}</span><span class="measure" aria-hidden="true"><i style="left:${x.left * 100}%;width:${x.width * 100}%"></i><b style="left:${x.zero * 100}%"></b></span><strong>${show(x.value)}</strong></summary>
 <p>${escape(x.detail)} <a class="cite" data-evidence="${x.ref}" href="#e-${x.ref}">Inspect evidence</a></p>
 ${canFork && x.variant ? '<button class="outline no-print" data-do="variant:' + i + '">Fork with this change</button>' : ''}
 </details>`,
   )
   .join(
     '',
   )}</div><small>These checks reuse the recorded evidence. Open any row to follow the calculation.</small></section>`
}
export function draft({ record: r, story: s, challenge: c, sha256 }) {
  const body = ['# ' + md(s.title), ...(s.title === s.question ? [] : [md(s.question)]), md(s.lead)]
  if (s.brief && !s.brief.outline) {
    body.push(
      ...s.brief.paragraphs.map(md),
      ...(s.brief.observations
        ? ['## Observations', ...s.brief.observations.map(md)]
        : ['## Coverage']),
      ...s.brief.coverage.map((x) =>
        md(x.label + ' · ' + x.refs.length + ' of ' + s.brief.sources.length + ' extracts'),
      ),
    )
    for (const f of s.brief.findings)
      body.push(
        '## ' + md(f.label),
        '> ' + md(f.text),
        md('[' + (f.index + 1) + '] ' + f.source.label + ' · ' + f.source.locator),
      )
    if (s.brief.comparison) body.push(md(s.brief.comparison))
    body.push(
      '## What still needs checking',
      ...s.brief.checks.map(md),
      '## Sources',
      ...s.brief.sources.map((item, i) =>
        md('[' + (i + 1) + '] ' + item.label + ' · ' + item.locator),
      ),
    )
  }
  if (r.study)
    body.push(
      '## What could change this result?',
      md(r.study.objection),
      md(r.study.test),
      ...r.study.claims.map((x) =>
        md(
          x.id +
            ' · ' +
            x.metric +
            ' = ' +
            x.value +
            ' ' +
            x.unit +
            ' · ' +
            x.formula +
            ' · ' +
            r.sources[x.source].sha256,
        ),
      ),
    )
  if (roleOf(r)) body.push('## Method', md(roleOf(r)))
  if (s.decision) {
    body.push(
      '## Decision · revision ' + s.decision.revision,
      md(s.decision.problem.fixed),
      md(s.decision.limitation),
      ...s.decision.comparison.map(([k, v]) => md(k + ' · ' + v)),
    )
    if (s.bridge) body.push(md(s.bridge.reason), md(s.bridge.next))
  }
  if (s.continuity) {
    const t = s.continuity
    body.push(
      '## Revision ' + t.stage,
      md(t.reason),
      md(t.claim),
      md(t.forecast),
      md(t.method),
      md(s.turn),
    )
  }
  if (s.type === 'discovery') {
    if (s.repeat) body.push(md(s.repeat))
    body.push(
      '## Local prediction · ' + md(s.protocol.at),
      md(s.protocol.link.mapping),
      md(s.protocol.claim || s.turn),
      md(s.turn),
      md(s.protocol.defeat || ''),
      md(s.summary || ''),
      md(s.boundary || ''),
    )
    if (s.revision)
      body.push(
        '## Revised prediction · ' + md(s.revision.at),
        md(s.revision.claim),
        md(s.followNote),
      )
    body.push('Originality · ' + md(s.originality), md(s.protocol.link.search.unavailable))
  }
  if (s.quote)
    body.push('> ' + md(s.quote) + ' — ' + md(s.time) + ' [Source](#' + (s.quoteId || 'clip') + ')')
  if (s.type === 'research') {
    if (s.family) body.push(md(s.family))
    if (s.analysis.policies?.length)
      body.push(
        s.analysis.policies
          .map(
            (p) =>
              '- [Edition ' + p.edition + '](#source-' + p.i + ') · ' + md(r.sources[p.i].text),
          )
          .join('\n'),
      )
  }
  if (s.layout)
    body.push(
      ...s.layout.map(
        (side) =>
          '**' +
          side.name +
          '**\n\n' +
          side.bins
            .map(
              (b, i) =>
                '- [Box ' +
                (i + 1) +
                '](#' +
                b.key +
                ') · ' +
                b.items.map((t) => t.id + ' ' + t.weight).join(' + ') +
                ' = ' +
                b.total +
                ' kg',
            )
            .join('\n'),
      ),
      md(s.proof),
      md(s.scope),
    )
  if (s.scores)
    body.push(
      s.scores
        .map(
          (v, i) =>
            '- [' +
            ['Full context', 'Selected', 'Random'][i] +
            '](#score-' +
            i +
            ') · ' +
            Math.round(v.recall * s.denominator) +
            '/' +
            s.denominator +
            ' labels recovered in ' +
            v.whitespaceTokens +
            ' whitespace tokens',
        )
        .join('\n'),
    )
  if (s.caption && !s.layout) body.push(md(s.caption.split(' Select ')[0]))
  if (!s.layout && s.turn !== s.title && s.turn !== s.lead) body.push(md(s.turn))
  if (s.missing) body.push('> ' + md(s.missing.text) + ' [Omitted evidence](#lost)')
  if (c)
    body.push(
      '## ' + md(c.question),
      md(c.summary),
      md(c.method),
      '| Setting | Result | Calculation |\n| --- | ---: | --- |\n' +
        c.rows
          .map(
            (x) =>
              '| [' +
              md(x.label) +
              '](#' +
              x.ref +
              ') | ' +
              show(x.value) +
              ' | ' +
              md(x.detail) +
              ' |',
          )
          .join('\n'),
    )
  body.push(
    '## Next test',
    md(s.action),
    '## Decision trail',
    r.steps.map((x) => x.id + '. ' + md(x.observation) + ' ' + md(x.next)).join('\n'),
  )
  if (s.exhibits.length)
    body.push(
      '## Evidence',
      ...s.exhibits.map(
        (e) =>
          '<a id="' +
          e.id +
          '"></a>\n\n### ' +
          md(e.name) +
          '\n\n' +
          md(e.kind) +
          ' · ' +
          md(e.location) +
          '\n\n' +
          clean(e.body)
            .split(/\r\n?|\n/)
            .map((l) => '    ' + l)
            .join('\n') +
          '\n\n' +
          md(e.scope),
      ),
    )
  return (
    [
      ...body,
      md(s.rights) + ' · ' + md(s.visibility),
      'OpenExplora · ' + r.id + ' · ' + r.evaluator + ' · ' + md(r.created),
      'Record SHA-256 · `' + sha256 + '`',
    ].join('\n\n') + '\n'
  )
}
// Text stays editable. Bound line widths even for long unbroken identifiers.
export function plate({ story: s, challenge: c, sha256 }) {
  const parts = []
  const ink = '#133a40',
    muted = '#3e6265',
    teal = '#00756c',
    rust = '#ad451d'
  let y = 74
  function text(x, str, size, color = ink, weight = 400, anchor = 'start', max = 1064) {
    const label = clean(str)
    const length =
      Array.from(label).reduce(
        (n, ch) =>
          n +
          (/[il ,.!’]/.test(ch)
            ? 0.29
            : /[A-Zmw]/.test(ch)
              ? 0.74
              : ch.codePointAt(0) > 255
                ? 1
                : 0.56),
        0,
      ) * size
    parts.push(
      `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" ${length > max ? 'textLength="' + max + '" lengthAdjust="spacingAndGlyphs"' : ''}>${escape(label)}</text>`,
    )
  }
  function wrap(str, size, weight = 400, color = ink) {
    const n = Math.floor(1750 / size)
    let line = ''
    for (const word of clean(str).trim().split(/\s+/)) {
      if (line && line.length + word.length >= n) {
        text(68, line, size, color, weight)
        y += size * 1.28
        line = ''
      }
      line += (line ? ' ' : '') + word
    }
    if (line) {
      text(68, line, size, color, weight)
      y += size * 1.28
    }
  }
  text(68, 'OpenExplora', 29, teal, 700)
  text(
    1132,
    'FIELD NOTES   /   ' +
      (s.continuity ? 'REVISION ' + s.continuity.stage + '   /   ' : '') +
      s.type.toUpperCase() +
      '   /   ' +
      s.visibility.toUpperCase(),
    18,
    muted,
    700,
    'end',
  )
  y += 38
  parts.push(`<path d="M68 ${y}H1132" stroke="#a3bdb6"/>`)
  y += 70
  wrap(s.title, 48, 700)
  y += 3
  wrap(s.lead, 25, 400, muted)
  if (s.brief && !s.brief.outline) {
    y += 32
    wrap('Extracts mentioning each topic', 26, 700, teal)
    for (const { label, refs } of s.brief.coverage) {
      y += 44
      text(68, label, 23, ink, 600, 'start', 290)
      parts.push(
        '<rect x="380" y="' +
          (y - 20) +
          '" width="600" height="20" fill="#e2ebe5"/><rect x="380" y="' +
          (y - 20) +
          '" width="' +
          (600 * refs.length) / s.brief.sources.length +
          '" height="20" fill="#087267"/>',
      )
      text(1132, refs.length + ' / ' + s.brief.sources.length, 22, ink, 600, 'end')
    }
    y += 60
    for (const paragraph of s.brief.paragraphs) wrap(paragraph, 22)
  }
  if (s.decision) {
    y += 20
    for (const [label, value] of s.decision.comparison) wrap(label + ' · ' + value, 22, 600, teal)
    wrap(s.decision.limitation, 22, 400, muted)
  }
  if (s.layout) {
    y += 34
    const start = y
    const colors = [
      '#a7decc',
      '#ffc488',
      '#a5cee7',
      '#d0c3eb',
      '#f0d573',
      '#f9bdb4',
      '#c7dba0',
      '#dfcede',
      '#aacada',
    ]
    for (const [i, side] of s.layout.entries()) {
      y = start
      const x = 68 + i * 555
      text(x, side.name + '   /   ' + s.capacity + ' kg per box', 22, ink, 700)
      for (const bin of side.bins) {
        y += 66
        let cursor = x
        parts.push(
          '<g data-evidence="' +
            bin.key +
            '"><rect x="' +
            x +
            '" y="' +
            (y - 31) +
            '" width="507" height="48" fill="#e0e9e6"/>',
        )
        for (const t of bin.items) {
          const w = (t.weight / s.capacity) * 507
          parts.push(
            '<rect x="' +
              cursor +
              '" y="' +
              (y - 31) +
              '" width="' +
              (w - 2) +
              '" height="48" fill="' +
              colors[t.id.charCodeAt(0) - 65] +
              '"/>',
          )
          text(cursor + w / 2, t.id + ' · ' + t.weight, w < 60 ? 13 : 19, ink, 700, 'middle', w - 4)
          cursor += w
        }
        parts.push('</g>')
      }
    }
    y = start + Math.max(...s.layout.map((z) => z.bins.length)) * 66 + 58
    wrap(s.proof, 22, 500)
  } else if (s.scores) {
    y += 26
    s.scores.forEach((m, i) => {
      text(68, ['Full context', 'Selected passages', 'Random selection'][i], 23, teal, 700)
      text(
        425,
        Math.round(m.recall * s.denominator) +
          ' / ' +
          s.denominator +
          ' labels   ·   ' +
          m.whitespaceTokens +
          ' whitespace tokens',
        23,
      )
      y += 40
    })
    if (s.missing) wrap('Missing from the selection — “' + s.missing.text + '”', 23, 700, rust)
  } else if (s.type === 'solar' || s.type === 'transit' || s.type === 'research') {
    y += 24
    wrap(s.caption.split(' Select ')[0], 24, 700, teal)
    wrap(s.turn, 22)
  }
  if (c) {
    y += 44
    wrap(c.question, 33, 700)
    y += 8
    wrap(c.summary, 24)
    y += 20
    for (const [i, row] of scale(c.rows).entries()) {
      const origin = 430 + 540 * row.zero
      parts.push(
        `<g id="trial-${i}" data-evidence="${row.ref}"><title>${escape(row.detail)}</title><rect x="430" y="${y - 19}" width="540" height="22" fill="#e1e9e3"/><rect x="${430 + 540 * row.left}" y="${y - 19}" width="${540 * row.width}" height="22" fill="${row.value < 0 ? rust : teal}"/><path d="M${origin} ${y - 24}v32" stroke="${ink}" stroke-width="2"/>`,
      )
      text(
        68,
        Array.from(row.label).length > 30
          ? Array.from(row.label).slice(0, 29).join('') + '…'
          : row.label,
        21,
        ink,
        500,
        'start',
        338,
      )
      text(1132, show(row.value), 22, ink, 700, 'end', 142)
      parts.push('</g>')
      y += 46
    }
    y += 9
    wrap(c.method, 21, 400, muted)
  }
  y += 28
  wrap('Next test', 22, 700, teal)
  wrap(s.action, 24)
  y += 24
  wrap(s.rights, 18, 400, muted)
  wrap('Run ' + s.id + '   /   Record SHA-256 ' + sha256.slice(0, 16) + '…', 18, 400, muted)
  const h = Math.ceil(y + 40)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${h}" width="1200" height="${h}" font-family="Arial, sans-serif" role="img" aria-labelledby="title description"><title id="title">${escape(s.title)}</title><desc id="description">${escape(s.lead + ' ' + (c?.summary || '') + ' ' + s.action)}</desc><rect width="1200" height="${h}" fill="#faf9f2"/>${parts.join('\n')}</svg>`
}
export function documents(pkg) {
  pkg = { ...pkg, story: displayStory(pkg.record, pkg.story) }
  const { record: r, challenge: c, story: s } = pkg
  const files = {
    'finding.md': draft(pkg),
    'comparison.svg': plate(pkg),
    'timeline.csv': table([
      ['step', 'observation', 'decision'],
      ...r.steps.map((x) => [x.id, x.observation, x.next]),
    ]),
  }
  const review = reviewSpans(r)
  if (review) {
    files['source-review.json'] = JSON.stringify(review, null, 2) + '\n'
    files['finding.md'] +=
      '\n## Source review\n\n' +
      review.status +
      '\n\n' +
      review.rows
        .map((x) => '- Source ' + x.source + ' [' + x.start + ', ' + x.end + ') · ' + md(x.text))
        .join('\n') +
      '\n'
  }
  if (c)
    files['sensitivity.csv'] = table([
      ['setting', 'value', 'calculation', 'evidence', 'measure'],
      ...c.rows.map((x) => [x.label, x.value, x.detail, x.ref, c.method]),
    ])
  for (const e of s.exhibits)
    files['evidence/' + e.id + '.txt'] = [
      e.name,
      e.kind,
      e.location,
      e.body,
      e.scope,
      s.rights,
      s.visibility,
      s.id,
    ].join('\n\n')
  if (s.type === 'discovery') {
    files['prediction.json'] =
      JSON.stringify(
        r.steps.filter((x) => x.artifact.protocol).map((x) => x.artifact),
        null,
        2,
      ) + '\n'
    if (s.rows)
      files['paired.csv'] = table([
        [
          'items',
          'kg',
          'band',
          'lists',
          'free',
          'capped',
          'added',
          'removed',
          'outside lists',
          'outside free',
          'outside capped',
          'scaled duplicates',
        ],
        ...[...s.rows, ...s.nearby, ...s.confirmation].map((x) => [
          x.n,
          x.capacity,
          x.band,
          x.total,
          x.free,
          x.tight,
          x.added,
          x.removed,
          x.outside.total,
          x.outside.free,
          x.outside.tight,
          x.scaled,
        ]),
      ])
    if (s.schedules)
      files['detection.csv'] = table([
        ['offsets', 'drift', 'jitter', 'distinct starts', 'total hits', 'first missed start'],
        ...[...s.schedules, ...s.tests].flatMap((x) =>
          x.results.map((v, i) => [
            x.offsets.join(' '),
            x.drifts[i],
            x.jitter.join(' '),
            v.covered,
            v.hits,
            v.miss ?? '',
          ]),
        ),
      ])
  }
  if (s.decision) {
    files['decision.json'] = JSON.stringify(s.decision, null, 2) + '\n'
    const a = s.decision.artifact
    if (s.type === 'inquiry') {
      files['review.csv'] = table([
        a.head,
        ...a.rows.map((v, i) => [v.id, ...(v.x || [v.title, v.text]), a.answers[i] ?? '?']),
      ])
      files['inspections.csv'] = table([
        ['approach', 'locked trial', 'inspection', 'id', 'outcome', 'recovery'],
        ...(a.closed ? a.all : [{ name: a.name, path: a.path, curve: [] }]).flatMap((t) =>
          t.path.map((v, j) => [
            t.name,
            t.name === a.name ? 'yes' : 'no',
            j + 1,
            a.rows[v.i].id,
            v.y ?? '?',
            t.curve[j] ?? '',
          ]),
        ),
      ])
    }
    if (s.type === 'outlook')
      files['predictions.csv'] = table([
        [
          a.step === 6 ? 'hour' : 'year',
          a.unit,
          'forecast',
          'method',
          'last reading',
          'chance of increase',
          'prior frequency',
          'absolute error',
          'baseline error',
          'Brier',
          'baseline Brier',
        ],
        ...a.rows.map((x) => [
          x.at,
          x.actual,
          x.value,
          x.method,
          x.carry,
          x.increase,
          x.frequency,
          x.error,
          x.baseError,
          x.brier,
          x.baseBrier,
        ]),
      ])
    if (a.feedback)
      files['feedback.csv'] = table([
        [
          'Hour',
          'Observed',
          'Adaptive value',
          'Chance of increase',
          'Scaled error',
          'Brier',
          'Prior state digest',
        ],
        ...a.feedback.rows.map((x, i) => [
          a.rows[i].at,
          x.actual,
          x.value,
          x.increase,
          ...x.loss,
          x.prior,
        ]),
      ])
    if (a.minuteSlots)
      files['schedule.csv'] = table([
        ['minute', 'zero-based slots'],
        ...a.minuteSlots.map((v, i) => [i + 1, v.join(' ')]),
      ])
    if (s.type === 'procedure') {
      files['procedure.json'] =
        JSON.stringify({ proposal: r.problem.proposal, ...r.steps[0].artifact }, null, 2) + '\n'
      if (a.results)
        files['alternatives.csv'] = table([
          ['transition min', 'option', 'key', 'finish', 'due', 'late'],
          ...a.results.flatMap((x) =>
            x.options.flatMap((o, i) =>
              o.timeline.map((t) => [
                x.cost,
                ['listed', 'grouped', 'unrestricted'][i],
                t.key,
                t.finish,
                t.due,
                String(t.late),
              ]),
            ),
          ),
        ])
      if (a.predictions)
        files['predictions.csv'] = table([
          ['line', 'key', 'stage', 'actual', 'prediction'],
          ...a.predictions.map((x) => [
            x.line,
            x.key,
            x.stage,
            x.actual,
            x.prediction ?? 'undefined',
          ]),
        ])
    }
    if (a.totals)
      files['placements.csv'] = table([
        ['capacity', 'cases', 'more boxes', 'saved boxes', 'feasible baseline', 'feasible optimum'],
        ...a.totals.rows.map((x) => [
          x.capacity,
          x.total,
          x.moreBoxes,
          x.fewerBoxes,
          x.feasible,
          x.feasibleExact,
        ]),
      ])
  }
  if (s.type === 'classifier')
    files['predictions.csv'] = table([
      [
        'sample',
        'first_two',
        'all',
        'training_row_first',
        'training_row_all',
        'ties_first',
        'ties_all',
      ],
      ...s.decision.artifact.predictions.map((x) => [
        x.sample,
        x.first.label,
        x.all.label,
        x.first.row,
        x.all.row,
        x.first.ties,
        x.all.ties,
      ]),
    ])
  if (s.type === 'coverage')
    files['paired.csv'] = table([
      ['date1', 'date2', 'hour', 'week1', 'week2', 'open1', 'open2', 'matched'],
      ...s.decision.artifact.slots.map(({ a, b, keep }) => [
        a.date,
        b.date,
        a.h,
        a.n,
        b.n,
        a.flag,
        b.flag,
        keep ? 'Yes' : 'No',
      ]),
    ])
  if (s.type === 'coverage' && s.decision.artifact.city) {
    const [wd, we] = s.decision.artifact.city.profile.groups
    files['riding-hours.csv'] = table([
      ['hour', 'weekday_rentals', 'weekend_rentals', 'weekday_total', 'weekend_total'],
      ...wd.counts.map((n, h) => [h, n, we.counts[h], wd.total, we.total]),
    ])
  }
  if (r.study) files['study.json'] = JSON.stringify(r.study, null, 2) + '\n'
  if (r.assembly || r.lineage) {
    files['assembly.json'] =
      JSON.stringify(
        { revision: r.series?.number || 1, inputs: r.assembly || r.lineage },
        null,
        2,
      ) + '\n'
    if (r.assembly)
      files['joined.csv'] = table(r.sources[0].text.split('\n').map((row) => row.split(',')))
  }
  if (c?.costs)
    files['box-cost.csv'] = table([
      Object.keys(c.costs[0]),
      ...c.costs.map((x) => Object.values(x)),
    ])
  if (s.analysis?.covered)
    files['daily.csv'] = table([
      ['register', 'window', 'day', s.analysis.unit, 'coverage', 'evidence'],
      ...s.analysis.covered.map((x) => [
        x.dataset,
        x.window,
        x.id,
        x.value,
        x.excluded ? 'missing' : 'observed',
        'reading-' + x.line,
      ]),
    ])
  if (s.cues.length) {
    let t = 0
    const stamp = (sec) => new Date(sec * 1000).toISOString().slice(11, 23)
    files['transcript.vtt'] =
      'WEBVTT\n\n' +
      s.cues
        .map((c) => {
          const start = t
          t += c.seconds
          return stamp(start) + ' --> ' + stamp(t) + '\n' + c.title + '\n' + c.text + '\n\n'
        })
        .join('')
  }
  return files
}

// Supplementary review over the complete snapshots. This never rewrites the
// signed record or changes a denominator. Offsets index the original JS string.
export function reviewSpans(r, variant = 'coverage') {
  if (!['evidence', 'research'].includes(r.plan.method) || r.status !== 'complete') return null
  const tokens = (s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
  const question = tokens(r.question),
    keys = new Set([...question].filter((x) => /\d/.test(x) && /[a-z]/.test(x)))
  const trace = r.steps[1]?.artifact?.trace
  for (const key of [trace?.route?.meter, trace?.route?.dataset, trace?.crosswalk?.code])
    if (key) keys.add(key.toLowerCase())
  const all = [],
    seen = new Map()
  let scanned = 0
  for (const [source, s] of r.sources.entries()) {
    for (const m of s.text.matchAll(/[^\n]+/g)) {
      const line = m[0],
        key = line.trim().replace(/\s+/g, ' ')
      if (!key) continue
      scanned++
      if (variant !== 'lexical' && seen.has(key)) {
        seen.get(key).copies++
        continue
      }
      const words = tokens(line)
      let matches = 0,
        exact = false
      for (const word of words) {
        if (question.has(word)) matches++
        if (keys.has(word)) exact = true
      }
      const objection =
        /\b(?:never|denied|not|cannot|except\w*|incorrect|withdraw\w*|supersed\w*|missing|obsolete|disregard|invalid\w*|retract\w*|amend\w*|revision|replace\w*|correct\w*|erratum|exclude\w*|ignore|unless|reject\w*)\b/i.exec(
          line,
        )
      const conflict = !!objection
      const mandatory = variant === 'coverage' && (conflict || trace?.quality?.includes(source))
      const score =
        matches +
        (variant !== 'lexical' && variant !== 'unique' && exact ? 1000 : 0) +
        (mandatory ? 10000 : 0)
      const anchor = objection?.index ?? 0
      const offset = Math.max(0, anchor - 180)
      const text = line.slice(offset, offset + 560)
      const span = {
        source: source + 1,
        start: m.index + offset,
        end: m.index + offset + text.length,
        sha256: s.sha256,
        text,
        copies: 0,
        exact,
        conflict,
        mandatory: !!mandatory,
        partial: line.length > text.length,
        score,
      }
      all.push(span)
      seen.set(key, span)
    }
  }
  all.sort((a, b) => b.score - a.score || a.source - b.source || a.start - b.start)
  const rows = [],
    limit = r.plan.depth === 'focused' ? 6 : 12
  let bytes = 0,
    omitted = 0
  const encoder = new TextEncoder()
  // Take one lead from each source first inside the mandatory and optional bands.
  for (const priority of [true, false]) {
    const covered = new Set()
    const candidates = all.filter((x) => x.mandatory === priority)
    const first = [],
      rest = []
    for (const c of candidates) {
      ;(variant === 'coverage' && covered.has(c.source) ? rest : first).push(c)
      covered.add(c.source)
    }
    for (const row of [...first, ...rest]) {
      const size = encoder.encode(JSON.stringify(row)).length
      if (rows.length === limit || bytes + size > 8000) {
        if (priority) omitted++
        continue
      }
      bytes += size
      rows.push(row)
    }
  }
  const incomplete = omitted > 0 || rows.some((x) => x.mandatory && x.partial)
  const status = incomplete
    ? 'Some qualifying evidence does not fit. Keep the question open and inspect the complete originals.'
    : rows.some((x) => x.conflict)
      ? 'Review the exceptions below before relying on the comparison. A wording match alone does not establish a contradiction.'
      : 'These are leads from the supplied extracts. Missing evidence cannot establish a claim.'
  return {
    version: 'review-spans/1',
    status,
    scanned,
    distinct: all.length,
    omitted,
    incomplete,
    bytes,
    rows,
  }
}
