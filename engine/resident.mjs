// One supervised, offline process. No externally configurable model endpoint.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
export function resident(home, revision, idle = 90000) {
  const python = join(home, 'env/bin/python')
  let slot, timer, pending
  async function stop() {
    clearTimeout(timer)
    if (!slot) return
    const proc = slot
    slot = null
    pending?.fail(Error('Glimmer was stopped.'))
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
        if (reply.error) throw Error()
        pending.done(reply)
      } catch {
        pending.fail(Error('Glimmer returned no usable final answer.'))
      }
    })
  }
  function read(payload, timeout = 60000, usage = {}) {
    if (pending) throw Error('Glimmer is busy.')
    clearTimeout(timer)
    usage.reused = !!slot
    if (!slot) start()
    return new Promise((resolve, reject) => {
      const deadline = setTimeout(() => {
        pending.fail(Error('Glimmer reached the time limit.'))
        void stop()
      }, timeout)
      function finish(fn, x) {
        clearTimeout(deadline)
        pending = null
        if (slot) timer = setTimeout(stop, idle).unref()
        fn(x)
      }
      pending = {
        fail: (e) => finish(reject, e),
        done: (r) => {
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
