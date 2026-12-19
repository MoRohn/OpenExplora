// Loopback only. Simulate time to test alert deadlines separately from wall-clock drills.
import http from 'node:http'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { incidents, dispatch, deliver, signals, probe } from '../../ops/monitor.mjs'
const messages = []
const server = http.createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  if (req.url === '/broken') return res.writeHead(503).end()
  messages.push(JSON.parse(body))
  res.writeHead(204).end()
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const cfg = {
  environment: 'synthetic',
  origin: url,
  current: 'local-next',
  previous: 'local-stable',
  runbook: 'docs/OPERATIONS.md',
  evidence: 'local-drill',
}
const state = {},
  log = []
process.env.OE_ALERT_PAGE = url + '/broken'
process.env.OE_ALERT_WARN = url + '/warn'
process.env.OE_ALERT_FALLBACK = url + '/fallback'
async function sample(now, bad) {
  log.push(...(await dispatch(state, incidents(state, bad, now, cfg), now, cfg, deliver)))
}
try {
  const bad = signals({ state: 'degraded', monitored: true, canaryFailures: 2, canaryAgeMs: 90000 })
  await sample(0, bad)
  await sample(30000, bad)
  await sample(55000, bad)
  assert.equal(messages.length, 1)
  await sample(340000, bad)
  await sample(370000, [])
  await sample(400000, [])
  assert.deepEqual(
    messages.map((m) => m.kind),
    ['open', 'escalate', 'resolved'],
  )
  assert.ok(log.some((x) => !x.ok && x.route === 'page'))
  assert.ok(messages.every((x) => !JSON.stringify(x).includes('127.0.0.1')))
} finally {
  server.close()
  await once(server, 'close')
}
assert.deepEqual(await probe(cfg), ['outage'])
console.log(JSON.stringify({ localOnly: true, simulatedClock: true, log, messages }))
