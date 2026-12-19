import { spawn } from 'node:child_process'
import { writeFileSync, createReadStream } from 'node:fs'
import { once } from 'node:events'
import { createHash, randomBytes } from 'node:crypto'
import { tasks } from './research-set.mjs'
import { discover, calculate, indexSources } from '../engine/research.mjs'
import { contextFor, validateReading, readingGrammar } from '../engine/context.mjs'
import { spec } from '../engine/model.mjs'
const hashes = {
  mini: '263215c3cadd6e16740741a7624ab4cbb6c8e777688bd5331ecfbf5681c2f8ed',
  smol: spec.sha256,
  olmo: 'a87e10578f328b087f888ac7bd1018555e26028a1130980f20312b4de3a10d70',
}
const free = process.env.OE_UNCONSTRAINED === '1'
const models = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(hashes)
for (const type of models) {
  const path = '.work/' + type + '.gguf'
  const hash = createHash('sha256')
  for await (const data of createReadStream(path)) hash.update(data)
  if (hash.digest('hex') !== hashes[type]) throw Error('Check ' + path)
  const cold = process.env.OE_COLD === '1'
  if (cold && type !== 'smol') throw Error('Use OE_COLD=1 npm run eval:readers -- smol')
  const sessions = cold
    ? tasks.flatMap((task) =>
        ['full', 'bm25', 'without-learning', 'controller'].map((mode) => ({ task, mode })),
      )
    : [{}]
  const coldRows = []
  for (const session of sessions) {
    const start = performance.now(),
      key = randomBytes(24).toString('hex'),
      port = 44000 + Math.floor(Math.random() * 15000)
    const child = spawn(
      '/usr/bin/time',
      [
        '-l',
        '.work/llama/llama-server',
        '--offline',
        '-m',
        path,
        '--port',
        String(port),
        '--host',
        '127.0.0.1',
        '--api-key',
        key,
        '--no-webui',
        '--chat-template',
        'chatml',
        '--cache-ram',
        '0',
        '-c',
        '3072',
        '-t',
        '3',
        '-np',
        '1',
        ...(type === 'mini' ? ['--embedding', '--pooling', 'mean'] : []),
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
    let log = ''
    child.stderr.on('data', (s) => (log += s))
    const endpoint = 'http://127.0.0.1:' + port
    async function call(route, body) {
      const res = await fetch(endpoint + route, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(55000),
      })
      if (!res.ok)
        throw Error('llama status ' + res.status + ' ' + (await res.text()).slice(0, 180))
      return res.json()
    }
    const report = { type, sha256: hashes[type], runtime: spec.runtime, rows: [] }
    try {
      for (let i = 0; i < 250; i++) {
        if (child.exitCode !== null) throw Error('Model unavailable ' + log.slice(-2000, -440))
        if (await call('/health').catch(() => null)) break
        if (i === 249) throw Error('Local model startup timed out')
        await new Promise((ok) => setTimeout(ok, 150))
      }
      report.loadMs = Math.round(performance.now() - start)
      console.log(type, report.loadMs)
      for (const task of session.task ? [session.task] : tasks) {
        const { d, name, gold } = task
        const idx = indexSources(d.sources)
        const trace = discover(d.question, d.sources, { learn: true }, idx)
        const fixed = trace.ranked.slice(0, 3)
        if (type === 'mini') {
          const t = performance.now()
          const vectors = (
            await call('/v1/embeddings', { input: [d.question, ...d.sources.map((x) => x.text)] })
          ).data.map((x) => x.embedding)
          const ms = performance.now() - t
          const q = vectors.shift()
          const dense = vectors
            .map((v, i) => ({ i, score: v.reduce((s, n, j) => s + n * q[j], 0) }))
            .sort((a, b) => b.score - a.score)
            .map((x) => x.i)
          const ranks = (a, i) => (a.includes(i) ? 1 / (61 + a.indexOf(i)) : 0)
          const rrf = dense
            .slice()
            .sort(
              (a, b) =>
                ranks(trace.ranked, b) + ranks(dense, b) - ranks(trace.ranked, a) - ranks(dense, a),
            )
          report.rows.push({
            name,
            ms,
            dimension: q.length,
            fixed,
            dense: dense.slice(0, 3),
            rrf: rrf.slice(0, 3),
            gold,
          })
        } else {
          for (const mode of type === 'olmo'
            ? ['full', 'controller']
            : ['full', 'bm25', 'without-learning', 'controller']) {
            if (session.mode && session.mode !== mode) continue
            const current =
              mode === 'without-learning' ? discover(d.question, d.sources, {}, idx) : trace
            const tool = ['controller', 'without-learning'].includes(mode)
              ? calculate(d.sources, current)
              : null
            const c = contextFor(
              d,
              mode === 'full'
                ? d.sources.map((_, i) => i)
                : mode === 'bm25'
                  ? fixed
                  : current.selected,
              tool,
              mode !== 'full',
            )
            const t = performance.now()
            const response = await call('/completion', {
              grammar: free ? undefined : readingGrammar,
              prompt:
                '<|im_start|>user\n' +
                (type === 'smol' ? '/no_think\n' : '') +
                c.instruction +
                '<|im_end|>\n<|im_start|>assistant\n' +
                (type === 'smol' ? '<think>\n\n</think>\n' : ''),
              temperature: 0,
              seed: 17,
              n_predict: 180,
              cache_prompt: false,
              stop: ['<|im_end|>'],
            })
            let answer = null
            try {
              answer = validateReading(response.content.trim(), c)
            } catch {}
            const row = {
              name,
              mode,
              ids: c.ids,
              gold,
              answer,
              raw: response.content,
              ms: Math.round(performance.now() - t),
              input: response.timings.prompt_n,
              output: response.timings.predicted_n,
              correct: answer?.direction === task.direction,
              caveat: answer?.cause === 'unknown',
              citations: gold.every((i) => answer?.refs.includes(i)),
              coverage: gold.filter((i) => c.ids.includes(i)).length,
            }
            report.rows.push(row)
            console.log(type, name, mode, row.correct, row.citations, row.ms)
          }
        }
        idx.close()
      }
    } finally {
      // Signal only our llama process so /usr/bin/time records its peak.
      const { execFileSync } = await import('node:child_process')
      if (child.exitCode === null) {
        const exited = once(child, 'close')
        try {
          execFileSync('/usr/bin/pkill', ['-TERM', '-P', String(child.pid)])
        } catch {
          child.kill()
        }
        await exited
      }
      report.peakRSS = Number(log.match(/(\d+)\s+maximum resident set size/)?.[1]) || null
      if (cold)
        coldRows.push(
          ...report.rows.map((row) => ({ ...row, loadMs: report.loadMs, peakRSS: report.peakRSS })),
        )
      else
        writeFileSync(
          'docs/research-' + type + (free ? '-unconstrained' : '') + '.json',
          JSON.stringify(report, null, 2) + '\n',
        )
    }
  }
  if (cold)
    writeFileSync(
      'docs/research-cold.json',
      JSON.stringify(
        { type, sha256: hashes[type], runtime: spec.runtime, rows: coldRows },
        null,
        2,
      ) + '\n',
    )
}
