import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { trial, probabilities, actions } from './annual-policy.mjs'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const load = (file) => readFileSync(new URL('../' + file, import.meta.url))
function check(ok) {
  if (!ok)
    throw Error(
      'The reference cohort failed its data, rights, split or checkpoint checks. Restore this edition from a verified copy.',
    )
}
export function annualAudit(read = load) {
  const metadata = read('evals/annual/external.json'),
    split = read('evals/annual/protocol.json')
  check(
    sha(metadata) === '68ad8cfbbd999302260d6bb3d177b2440db9cbedbafe046dc1ef5003e2793dcb' &&
      sha(split) === '2e400d13e340373ff09a397245293408e181b8a98987d60d0811dbae69e2cc93',
  )
  const sources = JSON.parse(metadata),
    protocol = JSON.parse(split)
  const model = JSON.parse(read('learning/open/annual-v2.json')),
    checkpoint = sha(JSON.stringify(model))
  check(checkpoint === 'd5f3ce0cc2810c122f53acc12380faff3aa8e468d0ab847246dc0f8318e6307e')
  const raw = gunzipSync(read('evals/annual/external.json.gz'), { maxOutputLength: 8000000 })
  check(sha(raw) === sources.sha256)
  const rows = []
  let skipped = 0
  for (const [code, group] of Object.entries(JSON.parse(raw))) {
    const source = sources.indicators[code]
    check(
      source?.group === 'external' &&
        source.provider &&
        source.source &&
        source.license === 'https://creativecommons.org/licenses/by/4.0/',
    )
    for (const [iso, series] of Object.entries(group)) {
      check(
        /^[A-Z0-9]{3}$/.test(iso) &&
          Array.isArray(series) &&
          series.length === 33 &&
          series.every((x) => x === null || Number.isFinite(x)),
      )
      const bucket = parseInt(sha('oe-annual/1/' + iso).slice(0, 8), 16) % 10
      if (!protocol.countryBuckets.audit.includes(bucket)) continue
      for (const year of protocol.audit) {
        const i = year - 1990,
          history = series.slice(i - protocol.history, i)
        if (series[i] === null || history.includes(null)) {
          skipped++
          continue
        }
        const c = trial(history, series[i]),
          { p, action } = probabilities(model, c)
        rows.push({
          code,
          iso,
          year,
          history,
          observed: series[i],
          action: actions[action],
          forecast: c.values[action],
          p,
          frequency: c.frequency,
          level: c.loss[action],
          carry: c.loss[0],
          direction: (p - c.rise) ** 2,
          base: (c.frequency - c.rise) ** 2,
        })
      }
    }
  }
  const summarize = (xs) => {
    const mean = (k) => +(xs.reduce((v, r) => v + r[k], 0) / xs.length).toFixed(8)
    return {
      n: xs.length,
      current: { level: mean('level'), direction: mean('direction') },
      ref: { level: mean('carry'), direction: mean('base') },
    }
  }
  const indicators = Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r.code)).map(([k, xs]) => [k, summarize(xs)]),
  )
  check(rows.length === 6393 && Object.keys(indicators).length === 15)
  return {
    format: 'annual-audit/1',
    scope:
      'External audit only. Historical replay, no training or policy promotion. Each forecast uses the ten preceding values. Missing windows excluded.',
    checkpoint,
    protocol,
    sources,
    skipped,
    summary: summarize(rows),
    indicators,
    rows,
    rowsSHA256: sha(JSON.stringify(rows)),
  }
}
