// One supervised, offline process. No externally configurable model endpoint.
import { spawn, execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
function underPressure() {
  if (process.platform !== 'darwin') return false
  try {
    const state = execFileSync('/usr/bin/memory_pressure', ['-Q'], {
      encoding: 'utf8',
      timeout: 500,
    })
    return Number(state.match(/free percentage: (\d+)/)?.[1] ?? 100) < 15
  } catch {
    return false
  }
}
export function resident(home, revision, idle = 90000, pressure = underPressure) {
  let lastUse = 0
  const python = join(home, 'env/bin/python')
  let slot, timer, pending
  async function stop() {
    clearTimeout(timer)
    if (!slot) return
    const proc = slot
    slot = null
    pending?.fail(Object.assign(Error('Glimmer was stopped.'), { code: 'cancelled' }))
    proc.stdin.end()
    await new Promise((ok) => {
      const force = setTimeout(() => {
        if (proc.pid)
          try {
            process.kill(-proc.pid, 'SIGKILL')
          } catch {}
      }, 1500)
      proc.once('close', () => {
        clearTimeout(force)
        ok()
      })
    })
  }
  function start() {
    const child = spawn(python, ['-B', '-u', 'learning/bridge.py', join(home, revision)], {
      detached: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        HOME: process.env.HOME,
        PATH: '/usr/bin:/bin',
        PYTHONNOUSERSITE: '1',
        PYTHONDONTWRITEBYTECODE: '1',
        HF_HUB_OFFLINE: '1',
        HF_HUB_DISABLE_TELEMETRY: '1',
      },
    })
    slot = child
    function lost() {
      if (slot !== child) return
      slot = null
      pending?.fail(Error('Check the Glimmer installation, checksums and available memory.'))
    }
    child.on('error', lost).on('close', lost)
    child.stdin.on('error', lost)
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (slot !== child || !pending) return
      try {
        const reply = JSON.parse(line)
        if (reply.error) {
          pending.fail(
            Object.assign(Error('Glimmer returned no usable final answer.'), {
              code: reply.error,
              metrics: reply.metrics,
            }),
          )
          return
        }
        pending.done(reply)
      } catch {
        pending.fail(Error('Glimmer returned no usable final answer.'))
      }
    })
  }
  function read(payload, timeout = 60000, usage = {}) {
    if (pending) throw Error('Glimmer is busy.')
    const started = performance.now()
    if (pressure()) {
      void stop()
      return Promise.reject(
        Object.assign(Error('Waiting for memory headroom.'), { code: 'pressure' }),
      )
    }
    // A macOS sleep can outlast the monotonic idle timer.
    if (slot && Date.now() - lastUse >= idle) void stop()
    clearTimeout(timer)
    const end = Date.now() + timeout
    usage.reused = !!slot
    if (!slot) start()
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(
        () => {
          pending.fail(Error('Glimmer reached the time limit.'))
          void stop()
        },
        Math.max(1, timeout - (performance.now() - started)),
      )
      function finish(fn, x) {
        clearTimeout(deadline)
        usage.elapsedMs = Math.ceil(performance.now() - started)
        usage.metrics = x.metrics || []
        pending = null
        lastUse = Date.now()
        if (slot) timer = setTimeout(stop, idle).unref()
        fn(x)
      }
      pending = {
        fail: (e) => finish(reject, e),
        done: (r) => {
          if (Date.now() > end) {
            finish(
              reject,
              Object.assign(Error('Glimmer reached the time limit.'), {
                code: 'timeout',
                metrics: r.metrics,
              }),
            )
            void stop()
            return
          }
          usage.inputTokens = r.inputTokens
          usage.outputTokens = r.outputTokens
          finish(resolve, r)
        },
      }
      slot.stdin.write(JSON.stringify(payload) + '\n')
    })
  }
  return {
    get available() {
      return existsSync(python)
    },
    read,
    stop,
    pid: () => slot?.pid,
    loaded: () => !!slot,
  }
}
