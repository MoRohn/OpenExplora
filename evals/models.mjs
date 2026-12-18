import { spec, prompt } from '../engine/model.mjs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { writeFileSync, createReadStream } from 'node:fs'
import { corpus } from '../engine/retrieval.mjs'
const variants = [
  { model: 'SmolLM3', path: '.work/smol.gguf', ...spec },
  {
    model: 'Olmo 3',
    path: '.work/olmo.gguf',
    repo: 'lmstudio-community/Olmo-3-7B-Instruct-GGUF',
    revision: '893e8b40befaf8a27cadd1349c0a9cbbe529cffd',
    file: 'Olmo-3-7B-Instruct-Q4_K_M.gguf',
    sha256: 'a87e10578f328b087f888ac7bd1018555e26028a1130980f20312b4de3a10d70',
  },
]
const tests = [
  ['packing', 'Can taking big objects first waste a carton?'],
  ['table', 'Compare output for groups in CSV. weather,output\nclear,7\nrainy,3'],
  ['evidence', 'Two interviews disagree about who opened the bridge.'],
]
const results = []
for (const v of variants) {
  const digest = createHash('sha256')
  for await (const s of createReadStream(v.path)) digest.update(s)
  if (digest.digest('hex') !== v.sha256) throw Error('Model checksum failed')
  function call(input) {
    const text =
      v.model === 'SmolLM3'
        ? '<|im_start|>user\n/no_think\n' +
          input +
          '<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n'
        : '<|im_start|>system\nYou are a helpful function-calling AI assistant. You do not currently have access to any functions. <functions></functions><|im_end|>\n<|im_start|>user\n' +
          input +
          '<|im_end|>\n<|im_start|>assistant\n'
    const start = performance.now()
    const child = spawnSync(
      '/usr/bin/time',
      [
        '-l',
        '.work/llama/llama-completion',
        '-m',
        v.path,
        '-no-cnv',
        '--offline',
        '--no-display-prompt',
        '--no-warmup',
        '--temp',
        '0',
        '--seed',
        '17',
        '-c',
        '3072',
        '-n',
        '180',
        '-t',
        '3',
        '-p',
        text,
      ],
      { timeout: 65000, encoding: 'utf8', input: '' },
    )
    const ms = Math.round(performance.now() - start),
      s = child.stdout || '',
      log = child.stderr || ''
    let output = null
    try {
      output = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1))
    } catch {}
    return {
      input,
      output,
      ms,
      promptTokens: +log.match(/prompt eval time.*?\/\s*(\d+) tokens/)?.[1],
      rssBytes: +log.match(/(\d+)\s+maximum resident set size/)?.[1],
      status: child.status,
    }
  }
  const plans = tests.map(([method, question]) => {
    const x = call(prompt + '\n' + JSON.stringify({ question }))
    return {
      ...x,
      valid:
        ['evidence', 'packing', 'table'].includes(x.output?.method) &&
        typeof x.output.hypothesis === 'string' &&
        typeof x.output.challenge === 'string',
      correct: x.output?.method === method,
    }
  })
  let seed = 17
  const citation = []
  for (const [part, q, passages, gold] of corpus) {
    if (part !== 'test') continue
    const ranked = passages.map((t, i) => ({
      i,
      t,
      rank: q.split(' ').filter((w) => t.toLowerCase().includes(w)).length,
      rand: (seed = (seed * 16807) % 2147483647),
    }))
    for (const mode of ['fixed', 'chosen', 'random']) {
      const keep =
        mode === 'fixed'
          ? ranked
          : [...ranked]
              .sort((a, b) => (mode === 'random' ? b.rand - a.rand : b.rank - a.rank))
              .slice(0, 2)
      const x = call(
        'Which passages state a rule or exception for ' +
          q +
          '? Use only the provided IDs. Return JSON {"ids":[integer IDs]}.\n' +
          keep.map(({ i, t }) => i + ' ' + t).join('\n'),
      )
      const ids = Array.isArray(x.output?.ids) ? x.output.ids : []
      citation.push({
        ...x,
        mode,
        exact:
          ids.length === gold.length &&
          gold.every((i) => ids.includes(i)) &&
          ids.every((i) => keep.some((p) => p.i === i)),
        missed: !ids.includes(gold[1]) || !keep.some((p) => p.i === gold[1]),
      })
    }
  }
  results.push({ variant: v, plans, citation })
  writeFileSync('docs/model-measurements.json', JSON.stringify(results, null, 2))
  console.log(
    v.model,
    plans.map((p) => [p.valid, p.correct]),
    citation.map((c) => [c.mode, c.exact, c.missed, c.ms, c.promptTokens]),
  )
}
