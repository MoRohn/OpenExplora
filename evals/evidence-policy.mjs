// Optional on-device extractive QA. Never accessed by the planner or the UI.
import { resident } from '../engine/resident.mjs'
import { spec } from '../engine/model.mjs'
import { corpus, passages, comparePolicies } from '../engine/retrieval.mjs'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const reader = resident(process.env.OE_MUSE_HOME || '.data/muse', spec.revision)
const report = {
  model: spec.file,
  sha256: spec.sha256,
  temperature: spec.temperature,
  metric: 'Extractive answers, every required passage including the exception and no unrelated IDs',
  results: [],
}
try {
  const ask = async (query, lines, ids, usage) =>
    (
      await reader.read(
        {
          text:
            'Select all passage IDs needed to answer the topic, including any exceptions. Return only comma-separated numbers. Topic: ' +
            query +
            '\n' +
            ids.map((i) => i + 1 + '. ' + lines[i]).join('\n'),
          limit: 512,
        },
        60000,
        usage,
      )
    ).text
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
  writeFileSync('docs/learning/evidence.json', JSON.stringify(report, null, 2) + '\n')
  console.log(report.results.map(({ rows, ...x }) => x))
} finally {
  await reader.stop()
}
