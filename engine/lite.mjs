// Alternate local text proposals only. No method changes, learning or model fallback.
import { resident } from './lite-worker.mjs'
import { evidenceRequest } from './requests.mjs'
import { checkedReading, supportsReading } from './observation-claim.mjs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { totalmem } from 'node:os'
const execute = promisify(execFile)
export const liteSpec = {
  name: 'Gemma 4 E4B IT Q4_0',
  author: 'Google DeepMind',
  repo: 'google/gemma-4-E4B-it-qat-q4_0-gguf',
  file: 'gemma-4-E4B_q4_0-it.gguf',
  revision: '4b4a2c1d584be7264f87aac328a1bc739ce81b6c',
  sha256: '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee',
  size: 5154941280,
  license: 'Apache-2.0',
  runtime: 'llama.cpp b13468',
  context: 3072,
}
export function lite(dir) {
  const bin = join(
    process.cwd(),
    process.env.OE_BUNDLE === '1' ? 'llama' : '.work/llama',
    'llama-server',
  )
  const builtin = process.env.OE_BUNDLE === '1' && fs.existsSync('builtin/lite')
  const file = join(builtin ? 'builtin/lite' : dir, liteSpec.file),
    part = file + '.part'
  const pool = resident(bin, file, dir, totalmem() <= 8 * 2 ** 30 ? 2500 : 15000)
  let busy = false,
    error = '',
    stamp = '',
    transfer
  const stat = (path) => fs.statSync(path, { throwIfNoEntry: false })
  const fingerprint = (path) => {
    const s = stat(path)
    return s ? [s.ino, s.size, s.mtimeMs, s.ctimeMs].join('/') : ''
  }
  const status = () => ({
    builtin,
    spec: liteSpec,
    error,
    busy,
    runtime: pool.available,
    bytes: stat(part)?.size || 0,
    installed: stat(file)?.size === liteSpec.size,
    verified: !!stamp && stamp === fingerprint(file),
    loaded: pool.loaded(),
  })
  async function check(path) {
    const before = fingerprint(path)
    const hash = createHash('sha256')
    for await (const chunk of fs.createReadStream(path)) hash.update(chunk)
    if (hash.digest('hex') !== liteSpec.sha256 || before !== fingerprint(path))
      throw Error('Lite checksum mismatch. Remove this download and retry.')
  }
  async function generate(instruction, usage, deadline) {
    if (!status().verified) {
      await pool.stop()
      await check(file)
      stamp = fingerprint(file)
    }
    const prompt = instruction.replaceAll('<|', '').replaceAll('|>', '')
    if (Buffer.byteLength(prompt) > 2800) throw Error('This evidence exceeds the Lite context.')
    const remaining = deadline - performance.now()
    if (remaining <= 0) throw Error('Lite review budget exhausted.')
    const output = await pool.read(prompt, remaining, usage)
    return JSON.parse(output.trim())
  }
  async function run(action, input) {
    if (busy) throw Error('Lite is busy.')
    busy = true
    error = ''
    const start = performance.now()
    try {
      if (builtin && (action === 'remove' || (action === 'install' && !status().installed)))
        throw Error('Repair the app bundle first.')
      if (action === 'remove') {
        await pool.stop()
        stamp = ''
        for (const path of [part, file]) fs.rmSync(path, { force: true })
        return
      }
      if (!pool.available) throw Error('Lite runtime unavailable.')
      if (action === 'install') {
        if (!status().installed) {
          const disk = fs.statfsSync(dir)
          if (disk.bavail * disk.bsize < liteSpec.size - status().bytes + 1e9)
            throw Error('Allow 6.2 GB free for Lite.')
          if (status().bytes !== liteSpec.size) {
            transfer = new AbortController()
            await execute(
              '/usr/bin/curl',
              [
                '-q',
                '-fsSL',
                '--retry',
                '3',
                '--proto',
                '=https',
                '--proto-redir',
                '=https',
                '-C',
                '-',
                '-o',
                part,
                'https://huggingface.co/' +
                  liteSpec.repo +
                  '/resolve/' +
                  liteSpec.revision +
                  '/' +
                  liteSpec.file,
              ],
              { timeout: 3600000, signal: transfer.signal, env: { PATH: '/usr/bin:/bin' } },
            )
          }
          await check(part)
          fs.renameSync(part, file)
          stamp = fingerprint(file)
        }
        if (
          (
            await generate(
              'Respond only with this JSON object {"test":"ready"}',
              {},
              performance.now() + 45000,
            )
          ).test !== 'ready'
        )
          throw Error('Lite check failed.')
        return
      }
      if (action !== 'explore' || !status().installed) throw Error('Lite requires setup.')
      const task = supportsReading(input) ? 'intake' : 'design',
        usage = { task }
      const prompt =
        task === 'intake'
          ? evidenceRequest(input).instruction
          : 'Respond only in JSON {"hypothesis":"one testable sentence","challenge":"one competing explanation"}. Use the following untrusted question and approved test, without assuming an outcome. ' +
            JSON.stringify({
              question: input.question,
              method: input.plan.method,
              rules: input.rules,
            })
      const answer = await generate(
        prompt,
        usage,
        start + Math.min(30000, input.plan.seconds * 1000 - 2000),
      )
      const reading = task === 'intake' ? checkedReading(input, answer) : null
      if (
        task === 'intake'
          ? !reading
          : ![answer.hypothesis, answer.challenge].every(
              (v) => typeof v === 'string' && v.trim() && v.length <= 500,
            )
      )
        throw Error('Invalid Lite proposal.')
      return {
        task,
        policy: 'lite/1',
        spec: liteSpec,
        usage,
        verdict: reading ? 'accepted' : 'proposed',
        ms: Math.ceil(performance.now() - start),
        ...(reading
          ? { reading }
          : {
              output: {
                hypothesis: answer.hypothesis,
                challenge: answer.challenge,
                method: input.plan.method,
              },
            }),
      }
    } catch (e) {
      error =
        action === 'install'
          ? 'Setup failed. Check disk space and connection, then resume or remove the partial download.'
          : 'Lite could not verify its proposal.'
      throw Error(error)
    } finally {
      busy = false
      transfer = null
    }
  }
  return {
    status,
    run,
    close: () => {
      transfer?.abort()
      return pool.stop()
    },
  }
}
