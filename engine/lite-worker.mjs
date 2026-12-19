// Use a private per-process socket. Do not expose a model port or cache prompts.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { freemem } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { once } from 'node:events'
export function resident(bin, model, home, idle = 90000) {
  let slot = null,
    timer
  const available = existsSync(bin) && process.platform === 'darwin' && process.arch === 'arm64'
  function stop() {
    clearTimeout(timer)
    const prior = slot
    if (!prior) return
    slot = null
    prior.child.kill()
    const force = setTimeout(() => {
      if (prior.child.exitCode === null && prior.child.signalCode === null)
        prior.child.kill('SIGKILL')
    }, 1500)
    force.unref()
    return prior.done
  }
  function start() {
    const folder = mkdtempSync('/tmp/openexplora-')
    const socketPath = folder + '/reader.sock',
      key = randomBytes(32).toString('hex')
    const child = spawn(
      bin,
      [
        '--offline',
        '--host',
        socketPath,
        '-m',
        model,
        '--no-webui',
        '--no-slots',
        '--no-cache-prompt',
        '--cache-ram',
        '0',
        '--jinja',
        '--reasoning',
        'off',
        '--no-mmproj',
        '--no-context-shift',
        '-np',
        '1',
        '-t',
        '2',
        '-c',
        '3072',
      ],
      { stdio: 'ignore', env: { LLAMA_API_KEY: key, HOME: home, PATH: '/usr/bin:/bin' } },
    )
    const done = once(child, 'close')
      .catch(() => {})
      .then(() => {
        rmSync(folder, { recursive: true, force: true })
        if (slot?.child === child) slot = null
      })
    slot = { child, socketPath, key, done }
    return slot
  }
  function call(worker, path, remaining, data) {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          path,
          socketPath: worker.socketPath,
          method: data ? 'POST' : 'GET',
          agent: false,
          signal: AbortSignal.timeout(Math.max(1, Math.floor(remaining))),
          headers: { Authorization: 'Bearer ' + worker.key, 'Content-Type': 'application/json' },
        },
        (res) => {
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (x) => {
            body += x
            if (body.length > 65536) res.destroy(Error('Large response'))
          })
          res.on('error', reject)
          res.on('end', () => {
            try {
              if (res.statusCode !== 200) throw Error('Reader unavailable')
              resolve(JSON.parse(body))
            } catch (e) {
              reject(e)
            }
          })
        },
      )
      req.on('error', reject)
      req.end(data ? JSON.stringify(data) : undefined)
    })
  }
  async function read(prompt, timeout, usage) {
    clearTimeout(timer)
    const t = performance.now(),
      deadline = t + timeout
    const warm = !!slot
    const worker = slot || start()
    try {
      while (!warm) {
        if (slot !== worker || performance.now() + 150 >= deadline)
          throw Error('Local reader did not start.')
        if (
          existsSync(worker.socketPath) &&
          (await call(worker, '/health', Math.min(500, deadline - performance.now())).catch(
            () => null,
          ))
        )
          break
        await sleep(80)
      }
      if (usage) {
        usage.reused = warm
        usage.readyMs = Math.round(performance.now() - t)
      }
      const data = await call(worker, '/v1/chat/completions', deadline - performance.now(), {
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        temperature: 0,
        seed: 17,
        max_tokens: 180,
        cache_prompt: false,
      })
      if (usage) {
        usage.inputTokens = data.usage.prompt_tokens
        usage.outputTokens = data.usage.completion_tokens
      }
      if (data.choices[0]?.finish_reason !== 'stop')
        throw Error('Reader input exceeded the context window.')
      return data.choices[0].message.content
    } catch (e) {
      await stop()
      throw e
    } finally {
      if (slot === worker) {
        const end = Date.now() + idle
        const poll = () => {
          if (slot !== worker) return
          if (Date.now() >= end || freemem() < 512 * 2 ** 20) stop()
          else timer = setTimeout(poll, Math.min(10000, end - Date.now())).unref()
        }
        timer = setTimeout(poll, Math.min(idle, 10000)).unref()
      }
    }
  }
  return { available, read, stop, loaded: () => !!slot }
}
