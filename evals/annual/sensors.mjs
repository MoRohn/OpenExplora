import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { digest } from './data.mjs'
import { blank, trial } from '../../engine/annual-policy.mjs'
const load = (f) => readFileSync(new URL(f, import.meta.url))
export const sensor = JSON.parse(load('sensor-protocol.json'))
const bytes = gunzipSync(load('stations.json.gz'))
if (digest(bytes) !== sensor.sha256) throw Error('Changed sensor archive.')
export const stations = JSON.parse(bytes)
export function extend(parent) {
  const model = blank(3)
  parent.level.forEach((w, i) => model.level[i].splice(0, w.length, ...w))
  model.direction.splice(0, parent.direction.length, ...parent.direction)
  return model
}
export function readings(split) {
  const [from, to, start, end, stride] = sensor[split]
  const rows = []
  for (const [site, channels] of Object.entries(stations).slice(from, to)) {
    for (const [code, history] of Object.entries(channels)) {
      if (split !== 'audit' && sensor.unseen.includes(code)) continue
      for (let i = start + 10; i < end; i += stride) {
        const xs = history.slice(i - 10, i)
        if (history[i] === null || xs.includes(null)) continue
        rows.push({
          site,
          code,
          slot: i,
          iso: Math.floor((i - start) / 28),
          year: 1 + Math.floor((i - start) / 365),
          ...trial(xs, history[i], 3),
        })
      }
    }
  }
  return rows
}
