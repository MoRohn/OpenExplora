// Optional on-device extractive QA. Never accessed by the planner or the UI.
import { resident } from '../engine/resident.mjs'
import { spec } from '../engine/model.mjs'
import { corpus, passages, comparePolicies } from '../engine/retrieval.mjs'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const file = process.env.OE_WEIGHTS || '.work/smol.gguf'
assert.equal(
  execFileSync('shasum', ['-a', '256', file], { encoding: 'utf8' }).split(' ')[0],
  spec.sha256,
)
const reader = resident(
  process.env.OE_LLAMA_SERVER || '.work/llama/llama-server',
  file,
  process.cwd() + '/.work',
)
const report = {
  model: spec.file,
  sha256: spec.sha256,
  seed: 17,
  metric: 'Extractive answers, every required passage including the exception and no unrelated IDs',
  results: [],
}
try {
  const grammar = 'root ::= [1-4] ("," [1-4]){0,3}'
  const ask = async (query, lines, ids, usage) =>
    reader.read(
      '<|im_start|>system\nSelect all passage IDs needed to answer the topic, including any exceptions. Return only comma-separated numbers. /no_think<|im_end|>\n<|im_start|>user\nTopic: ' +
        query +
        '\n' +
        ids.map((i) => i + 1 + '. ' + lines[i]).join('\n') +
        '<|im_end|>\n<|im_start|>assistant\n',
      grammar,
      55000,
      usage,
    )
  await ask('warmup', ['Test.'], [0], {})
  for (const { policy, tokens, retained } of comparePolicies()) {
    const rows = []
    for (const [, query, lines, gold] of corpus.filter((x) => x[0] === 'test')) {
      const ids = passages(query, lines, policy),
        usage = {}
      const t = performance.now()
      const selected = (await ask(query, lines, ids, usage))
        .trim()
        .split(',')
        .map((x) => Number(x) - 1)
      const ms = Math.round(performance.now() - t)
      const rssKiB = Number(
        execFileSync('ps', ['-o', 'rss=', '-p', String(reader.pid())], { encoding: 'utf8' }).trim(),
      )
      const supported =
        selected.length === gold.length &&
        gold.every((i) => ids.includes(i) && selected.includes(i))
      rows.push({
        query,
        ids,
        selected,
        gold,
        supported,
        ms,
        rssKiB,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      })
    }
    report.results.push({
      policy,
      tokens,
      retained,
      supported: rows.filter((x) => x.supported).length,
      rows,
    })
  }
  writeFileSync('docs/evidence-policy.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report.results.map(({ rows, ...x }) => x))
} finally {
  await reader.stop()
}
