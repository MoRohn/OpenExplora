// A process may retain one request's immutable source bytes between steps.
// A different run, even with identical sources, always gets a new address space.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
const interrupted = () => Object.assign(Error('Worker interrupted.'), { code: 'OE_WORKER_EXIT' })
export function lanes(capacity, metrics) {
  const slots = new Map()
  function stop(id) {
    const s = slots.get(id)
    if (!s) return
    slots.delete(id)
    clearTimeout(s.timer)
    s.child.kill('SIGKILL')
    s.pending?.reject(interrupted())
  }
  function open(id) {
    if (slots.size >= capacity) {
      const idle = [...slots].find(([, s]) => !s.pending)
      if (!idle) throw Error('No isolated worker slot.')
      stop(idle[0])
    }
    const child = spawn(
      process.execPath,
      [
        '--permission',
        ...['engine', 'web/plans.js', 'web/design.js', 'web/story.js', 'web/measurements.js'].map(
          (p) => '--allow-fs-read=' + join(process.cwd(), p),
        ),
        '--max-old-space-size=96',
        'engine/worker.mjs',
        '--steps',
      ],
      { env: { LANG: 'en_US.UTF-8' } },
    )
    const s = { child, count: 0, bytes: 0 }
    slots.set(id, s)
    metrics.starts++
    const abort = () => {
      if (slots.get(id) === s) stop(id)
    }
    child.on('error', abort)
    child.on('close', abort)
    child.stdin.on('error', abort)
    child.stderr.resume()
    let data = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (part) => {
      data += part
      if (!s.pending || Buffer.byteLength(data) > 2000000) return abort()
      if (!data.endsWith('\n')) return
      let reply
      try {
        reply = JSON.parse(data)
      } catch {
        return abort()
      }
      data = ''
      const pending = s.pending
      s.pending = null
      clearTimeout(s.timer)
      if (reply.error) {
        stop(id)
        pending.reject(Error(reply.error))
        return
      }
      if (!reply.result?.usage) {
        stop(id)
        pending.reject(interrupted())
        return
      }
      const rss = reply.result.usage.peakKiB
      metrics.highKiB = Math.max(metrics.highKiB, rss)
      if (reply.result.done || s.count >= 6 || rss >= 96 * 1024) stop(id)
      else s.timer = setTimeout(abort, 3000).unref()
      pending.resolve(reply.result)
    })
    return s
  }
  return {
    stop,
    trim() {
      for (const [id, s] of slots) if (!s.pending) stop(id)
    },
    close() {
      for (const id of slots.keys()) stop(id)
    },
    run(run, budget) {
      const s = slots.get(run.id) || open(run.id)
      if (s.pending) throw Error('Concurrent use of one attempt')
      clearTimeout(s.timer)
      // Only reuse the immutable prefix within the same run. Recheck its identity.
      const { sources, ...rest } = run
      const signature = JSON.stringify(sources.map((x) => [x.sha256, x.label, x.kind, x.locator]))
      const reuse = s.signature === signature
      const message = JSON.stringify({ data: reuse ? rest : run }) + '\n'
      if (Buffer.byteLength(message) > 4 * 1024 * 1024) {
        stop(run.id)
        throw Error('Worker input too large.')
      }
      if (reuse) metrics.hits++
      metrics.sent += Buffer.byteLength(message)
      s.signature = signature
      s.count++
      return new Promise((resolve, reject) => {
        s.pending = { resolve, reject }
        s.timer = setTimeout(() => stop(run.id), Math.max(1, Math.min(10000, Math.floor(budget))))
        s.child.stdin.write(message)
      })
    },
  }
}
