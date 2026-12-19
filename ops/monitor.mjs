// Run off-host. Store only bounded signals. Never include response bodies or URLs in errors.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
const severity = {
  outage: 'page',
  dns: 'page',
  tls: 'page',
  proxy: 'page',
  delivery: 'page',
  verifier: 'page',
  queue: 'page',
  release: 'page',
  deployment: 'page',
  oom: 'page',
  pressure: 'warn',
  disk: 'warn',
  wal: 'warn',
  backup: 'warn',
  restore: 'warn',
  cert: 'warn',
  monitor: 'page',
  burn: 'page',
  reports: 'warn',
}
export function signals(s) {
  const a = []
  if (
    ['degraded', 'unavailable', 'paused'].includes(s.state) ||
    s.canaryFailures >= 2 ||
    !s.monitored ||
    s.canaryAgeMs == null ||
    s.canaryAgeMs > 240000
  )
    a.push('verifier')
  if (s.heartbeatAgeMs > 35000 || s.oldestMs > 15000) a.push('queue')
  if (s.state === 'pressure' || s.lag > 300 || s.memory > 0.8) a.push('pressure')
  if (s.free < 1.5e9 || s.inodes < 10000) a.push('disk')
  if (s.wal > 64 * 1024 * 1024) a.push('wal')
  if (s.oomDelta > 0) a.push('oom')
  if (s.backupAge > 3600000) a.push('backup')
  if (s.restoreAge > 7 * 86400000) a.push('restore')
  if (s.certDays < 14) a.push('cert')
  if (s.deploymentFailed) a.push('deployment')
  if (s.reported) a.push('reports')
  if (s.monitorAge > 120000) a.push('monitor')
  return a
}
export function burn(samples, now) {
  // Aggregate one-minute bins. Require 100 requests per comparison window.
  const rate = (minutes) => {
    const rows = samples.filter((x) => x.t > now - minutes * 60000)
    const count = rows.reduce((n, x) => n + x.total, 0)
    return count < 100 ? 0 : rows.reduce((n, x) => n + x.bad, 0) / count / 0.001
  }
  return (rate(60) >= 14.4 && rate(5) >= 14.4) || (rate(360) >= 6 && rate(30) >= 6)
}
export function incidents(state, bad, now, cfg = {}) {
  const pending = []
  for (const signal of Object.keys(severity)) {
    let item = state[signal]
    if (bad.includes(signal)) {
      item ??= state[signal] = { start: now }
      delete item.clear
      if (cfg.silenceUntil > now && cfg.silenceUntil - now <= 3600000) continue
      const threshold = ['dns', 'tls', 'proxy', 'outage', 'monitor'].includes(signal)
        ? 60000
        : signal === 'verifier' || signal === 'queue'
          ? 30000
          : 120000
      if (now - item.start < threshold) continue
      if (!item.sent) pending.push({ signal, kind: 'open', item })
      else if (!item.ack && !item.escalated && now - item.sent >= 300000)
        pending.push({ signal, kind: 'escalate', item })
    } else if (item) {
      if (!item.sent) {
        delete state[signal]
        continue
      }
      item.clear ??= now
      if (now - item.clear >= 30000) pending.push({ signal, kind: 'resolved', item })
    }
  }
  return pending
}
export async function dispatch(state, events, now, cfg, send) {
  const log = []
  for (const { signal, kind, item } of events) {
    const level = kind === 'escalate' ? 'page' : severity[signal]
    const message = {
      environment: cfg.environment,
      start: new Date(item.start).toISOString(),
      kind,
      signal,
      level,
      current: cfg.current,
      previous: cfg.previous,
      impact: ['queue', 'verifier'].includes(signal)
        ? 'New Explorations may stall despite a working homepage.'
        : level === 'page'
          ? 'Public access or result integrity may be impaired.'
          : 'Service headroom or recovery may be impaired.',
      evidence: cfg.evidence,
      runbook: cfg.runbook,
      action:
        kind === 'resolved'
          ? 'Confirm backlog and replay.'
          : 'Check readiness, preserve records and pause admissions if checks fail.',
    }
    const routes = [level, 'fallback']
    for (const route of routes) {
      let ok = false
      try {
        ok = await send(route, message)
      } catch {}
      log.push({ at: now, signal, kind, route, ok })
      if (!ok) continue
      if (kind === 'resolved') delete state[signal]
      else if (kind === 'escalate') item.escalated = now
      else item.sent = now
      break
    }
  }
  return log
}
import { connect } from 'node:tls'
async function certificateDays(url) {
  return new Promise((resolve, reject) => {
    const socket = connect(
      { host: url.hostname, port: url.port || 443, servername: url.hostname },
      () => {
        const expiry = Date.parse(socket.getPeerCertificate().valid_to)
        socket.destroy()
        resolve((expiry - Date.now()) / 86400000)
      },
    )
    socket.setTimeout(6000, () => socket.destroy(Error('timeout')))
    socket.on('error', reject)
  })
}
export async function probe(cfg) {
  const url = new URL(cfg.origin)
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') throw Error('HTTPS required')
  const bad = new Set()
  const request = async (path) => {
    const r = await fetch(new URL(path, url), {
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    })
    if (!r.ok && path !== '/readyz') throw Error('response')
    return r
  }
  try {
    const live = await (await request('/livez')).json()
    if (live.status !== 'live') bad.add('proxy')
    if (live.revision !== cfg.current) bad.add('release')
  } catch (e) {
    const code = e.cause?.code || ''
    return [
      /ENOTFOUND|EAI_AGAIN/.test(code)
        ? 'dns'
        : /CERT|TLS|SSL/.test(code)
          ? 'tls'
          : e.message === 'response'
            ? 'proxy'
            : 'outage',
    ]
  }
  if (url.protocol === 'https:') {
    try {
      if ((await certificateDays(url)) < 14) bad.add('cert')
    } catch {
      bad.add('tls')
    }
  }
  await Promise.all([
    (async () => {
      try {
        const ready = await (await request('/readyz')).json()
        if (ready.revision !== cfg.current) bad.add('release')
        for (const s of signals(ready)) bad.add(s)
      } catch {
        bad.add('verifier')
      }
    })(),
    (async () => {
      try {
        const page = await (await request('/')).text()
        if (
          !page.includes('OpenExplora') ||
          (cfg.asset && !page.includes('/assets/' + cfg.current + '/app.js'))
        )
          bad.add('release')
        if (
          cfg.asset &&
          createHash('sha256')
            .update(await (await request('/assets/' + cfg.current + '/app.js')).bytes())
            .digest('hex') !== cfg.asset
        )
          bad.add('release')
        const info = await (await request('/api/info')).json()
        if (!info.demo || info.revision !== cfg.current) bad.add('release')
        if (cfg.macs && info.editions.map((x) => x.sha256).join(',') !== cfg.macs)
          bad.add('delivery')
        if (!Array.isArray(await (await request('/api/runs')).json())) bad.add('delivery')
      } catch {
        bad.add('delivery')
      }
    })(),
  ])
  return [...bad]
}
export async function deliver(route, message) {
  const dest = process.env['OE_ALERT_' + route.toUpperCase()]
  if (!dest) return false
  const url = new URL(dest)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
    return false
  return (
    await fetch(dest, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(5000),
    })
  ).ok
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [settings, statePath] = process.argv.slice(2)
  process.umask(0o077)
  do {
    const cfg = JSON.parse(readFileSync(settings))
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath)) : {}
    const now = Date.now()
    if (process.argv[4] === 'ack') {
      const item = state[process.argv[5]]
      if (!item?.sent) throw Error('No active incident')
      item.ack = now
    } else {
      const bad = cfg.watch ? [] : await probe(cfg)
      if (cfg.watch) {
        let heartbeat = 0
        try {
          heartbeat = Number(JSON.parse(readFileSync(cfg.watch)).heartbeat) || 0
        } catch {}
        if (now - heartbeat > 60000) bad.push('monitor')
      }
      if (cfg.telemetry) {
        try {
          const t = JSON.parse(readFileSync(cfg.telemetry))
          if (!t.at || now - t.at > 120000) bad.push('monitor')
          for (const signal of signals({ monitored: true, canaryAgeMs: 0, ...t })) bad.push(signal)
          if (burn((t.bins || []).slice(-360), now)) bad.push('burn')
        } catch {
          bad.push('monitor')
        }
      }
      const alerts = incidents(state, bad, now, cfg)
      console.log(
        JSON.stringify({ now, bad, delivery: await dispatch(state, alerts, now, cfg, deliver) }),
      )
      state.heartbeat = now
    }
    writeFileSync(statePath + '.next', JSON.stringify(state))
    renameSync(statePath + '.next', statePath)
    if (process.argv[4] !== 'loop') break
    await wait(20000)
  } while (true)
}
