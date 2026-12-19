// Public scheduler only. No record IDs or user material cross this boundary.
import { readFileSync, statfsSync, statSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks'
import { queue } from './queue.mjs'
import { pack, verify } from './record.mjs'
import { infer } from '../web/plans.js'

export function transition(previous, s) {
  const warning = s.memory >= 0.76 || s.lag > 300 || s.oldestMs > 5000 || s.psi > 10
  const pressure = warning ? previous.pressure + 1 : 0
  const raw =
    s.storage === false
      ? 'unavailable'
      : s.drain || s.free < 1e9 || s.inodes < 1000 || s.memory >= 0.92
        ? 'paused'
        : s.failures >= 2 || s.stale || s.oldestMs > 20000
          ? 'degraded'
          : pressure >= 2
            ? 'pressure'
            : 'healthy'
  const stable = raw === 'healthy' && !warning ? previous.stable + 1 : 0
  const state =
    raw !== 'healthy' || previous.state === 'healthy'
      ? raw
      : stable < 2
        ? previous.state
        : stable < 5
          ? 'recovering'
          : 'healthy'
  return { state, pressure, stable: Math.min(5, stable) }
}
export async function canary(parent, revision) {
  const dir = mkdtempSync(join(parent, '.probe-'))
  let q
  try {
    q = queue(dir, revision, true, { exclusiveWriter: true })
    const question = 'Compare mean value in group A and B.'
    const sources = [
      {
        label: 'Synthetic',
        kind: 'Table',
        locator: 'Health',
        text: 'group,value\nA,3\nA,5\nB,11\nB,13',
      },
    ]
    const plan = {
      ...infer(question, sources),
      method: 'table',
      group: 1,
      value: 2,
      seconds: 30,
      mode: 'once',
    }
    const { id } = q.create(
      { question, sources, plan, ticket: randomUUID(), consent: true },
      'synthetic',
    )
    for (let i = 0; i < 6 && (await q.tick()); i++) {}
    const record = q.get(id)
    if (
      record.status !== 'complete' ||
      verify(pack(record)).verified !== 2 ||
      record.steps[0].artifact.groups.map((g) => g.mean).join() !== '4,12'
    )
      throw Error('Canary failed')
    return true
  } finally {
    q?.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
function read(name) {
  try {
    return readFileSync('/sys/fs/cgroup/' + name, 'utf8')
  } catch {
    return ''
  }
}
function resources(dir) {
  const stat = statfsSync(dir)
  const ram = Number(read('memory.max'))
  const cache = Number(read('memory.stat').match(/^inactive_file (\d+)/m)?.[1] || 0)
  const bytes = Number(read('memory.current'))
  return {
    free: stat.bavail * stat.bsize,
    inodes: stat.files ? stat.ffree : Infinity,
    bytes,
    cache,
    memory: ram > 0 ? Math.max(0, bytes - cache) / ram : 0,
    psi: Number(read('memory.pressure').match(/some avg10=([\d.]+)/)?.[1] || 0),
    oom: Number(read('memory.events').match(/^oom_kill (\d+)/m)?.[1] || 0),
    wal: statSync(join(dir, 'archive.sqlite-wal'), { throwIfNoEntry: false })?.size || 0,
  }
}
export function serving(dir, revision) {
  const workers = process.env.OE_WORKERS === '2' ? 2 : 1
  const enabled = process.env.OE_CANARY === '1'
  const t0 = Date.now()
  let state = { state: 'healthy', stable: 5, pressure: 0 },
    heartbeat = t0,
    last = 0,
    attempt = 0,
    failures = 0,
    testing = false,
    drain = false,
    active = false,
    latest = {},
    gcMs = 0
  const delay = monitorEventLoopDelay({ resolution: 25 })
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) gcMs += entry.duration
  })
  const paused = () => drain || !['healthy', 'pressure', 'recovering'].includes(state.state)
  const capacity = () =>
    drain || ['paused', 'unavailable'].includes(state.state)
      ? 0
      : state.state === 'healthy'
        ? workers
        : 1
  const mode = () => (drain ? 'paused' : state.state)
  const message = () =>
    ({
      healthy: '',
      pressure: 'The queue is busy. Existing Explorations are still running.',
      recovering: 'Checks are recovering. Capacity is temporarily limited.',
      degraded:
        'New Explorations are paused while research checks recover. You can still read and export results.',
      paused: 'New Explorations are paused. Try again in a few minutes. Your session is preserved.',
      unavailable: 'Storage is unavailable. Please retry later.',
    })[mode()]
  return {
    policy: { workers, reuse: process.env.OE_REUSE === '1', paused, capacity },
    mode,
    message,
    paused,
    capacity,
    beat() {
      heartbeat = Date.now()
    },
    status() {
      return {
        state: mode(),
        heartbeatAgeMs: Date.now() - heartbeat,
        monitored: enabled,
        canaryAgeMs: last ? Date.now() - last : null,
        canaryFailures: failures,
        ...latest,
      }
    },
    drain() {
      drain = true
    },
    resume() {
      drain = false
    },
    start(db, wake) {
      delay.enable()
      observer.observe({ entryTypes: ['gc'] })
      const sample = async () => {
        if (active) return
        active = true
        try {
          const now = Date.now(),
            q = db.stats(),
            r = resources(dir)
          const stale = enabled && now - (last || t0) > 240000
          const lag = Math.round(delay.percentile(99) / 1e6)
          delay.reset()
          state = transition(state, {
            ...q,
            ...r,
            lag,
            failures,
            stale: stale || (q.queued > 0 && now - heartbeat > 25000),
            drain,
          })
          latest = { ...q, ...r, lag, gcMs: Math.round(gcMs), rss: process.memoryUsage.rss() }
          if (mode() !== 'healthy') db.trim()
          if (!drain) wake()
          if (
            enabled &&
            !testing &&
            !drain &&
            !q.busy &&
            !q.queued &&
            r.memory < 0.72 &&
            r.free >= 1e9 &&
            now - attempt >= (failures ? 30000 : 90000)
          ) {
            attempt = now
            testing = true
            try {
              await canary(dir, revision)
              last = Date.now()
              failures = 0
            } catch {
              failures++
            } finally {
              testing = false
            }
          }
        } catch {
          state = { state: 'unavailable', pressure: 0, stable: 0 }
        } finally {
          active = false
        }
      }
      const timer = setInterval(sample, 5000)
      timer.unref()
      return () => {
        clearInterval(timer)
        observer.disconnect()
        delay.disable()
      }
    },
  }
}
