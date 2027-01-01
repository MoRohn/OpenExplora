// The archive service has no Internet route. Its only peer for data collection
// accepts reviewed search terms, never a target, cookies or request headers.
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { measurementPlan } from '../web/measurements.js'
import { primary } from './primary.mjs'
import { safety } from '../web/safety.js'

function validate(query) {
  if (
    typeof query !== 'string' ||
    query.length > 140 ||
    !/^[\p{L}\p{N} ]+$/u.test(query) ||
    safety(query)
  )
    throw Error('Invalid measurement terms.')
  const plan = measurementPlan(query)
  if (!plan) throw Error('Unsupported measurement terms.')
  return plan
}

export function catalog(read = primary, now = Date.now) {
  const cache = new Map(),
    pending = new Map()
  let recent = [],
    lastIndex = -Infinity
  return async (query) => {
    const plan = validate(query)
    const key = createHash('sha256').update(query).digest('hex')
    const time = now()
    for (const [id, item] of cache) if (item.until <= time) cache.delete(id)
    if (cache.has(key)) return { ...cache.get(key).data, cached: true }
    if (pending.has(key)) return pending.get(key)
    recent = recent.filter((at) => time - at < 60000)
    const heavy = plan.kind === 'Annual returns'
    if (pending.size >= 3 || recent.length >= 12 || (heavy && time - lastIndex < 180000))
      throw Error('Catalog busy.')
    recent.push(time)
    if (heavy) lastIndex = time
    const job = read(query)
      .then((data) => {
        if (cache.size >= 8) cache.delete(cache.keys().next().value)
        cache.set(key, { until: now() + 300000, data })
        return data
      })
      .finally(() => pending.delete(key))
    pending.set(key, job)
    return job
  }
}
const lookup = catalog()
export async function measurements(query) {
  validate(query)
  if (process.env.OE_PRIMARY_SERVICE !== '1') return lookup(query)
  const r = await fetch('http://catalog:4333/', {
    method: 'POST',
    body: query,
    redirect: 'error',
    signal: AbortSignal.timeout(185000),
  })
  if (!r.ok) throw Error('Catalog unavailable.')
  return r.json()
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/') return res.writeHead(404).end()
      let query = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        query += chunk
        if (query.length > 140) throw Error()
      }
      const data = await lookup(query)
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(data))
    } catch {
      res.writeHead(503).end()
    }
  })
  server.requestTimeout = 5000
  server.maxConnections = 24
  server.listen(4333, '0.0.0.0')
}
