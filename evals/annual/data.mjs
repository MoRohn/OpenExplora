import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { trial } from '../../engine/annual-policy.mjs'
const load = (f) => readFileSync(new URL(f, import.meta.url))
export const protocol = JSON.parse(load('protocol.json')),
  sources = JSON.parse(load('sources.json'))
export const digest = (x) => createHash('sha256').update(x).digest('hex')
const data = gunzipSync(load('observations.json.gz'))
if (digest(data) !== sources.sha256) throw Error('Data snapshot changed.')
export const values = JSON.parse(data)
export const bucket = (iso) => parseInt(digest('oe-annual/1/' + iso).slice(0, 8), 16) % 10
export function cases(split, group = 'development', version = 2) {
  const extra = group === 'external' ? external() : null
  const years =
    split === 'training'
      ? Array.from({ length: 12 }, (_, i) => 2000 + i)
      : split === 'qualification'
        ? protocol.qualify
        : protocol.audit
  if ((group === 'external' || (group === 'transfer' && version === 1)) && split !== 'audit')
    throw Error('Reserved indicators.')
  const rows = []
  for (const [code, series] of Object.entries(group === 'external' ? extra.values : values)) {
    if (group !== 'external' && group !== 'expanded' && sources.indicators[code].group !== group)
      continue
    for (const [iso, history] of Object.entries(series)) {
      if (!protocol.countryBuckets[split].includes(bucket(iso))) continue
      for (const year of years) {
        const i = year - 1990,
          xs = history.slice(i - protocol.history, i)
        if (history[i] === null || xs.includes(null)) continue
        rows.push({ iso, year, code, ...trial(xs, history[i], version) })
      }
    }
  }
  return rows
}

export function external() {
  const sources = JSON.parse(load('external.json'))
  const bytes = gunzipSync(load('external.json.gz'))
  if (digest(bytes) !== sources.sha256) throw Error('External observations changed')
  return { values: JSON.parse(bytes), sources }
}
