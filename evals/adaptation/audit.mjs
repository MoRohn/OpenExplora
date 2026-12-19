import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { evaluateRank, ndcg, initial } from '../../engine/ranking.mjs'
import { digest } from '../../engine/cartridge.mjs'
import { paired, summarize } from './report.mjs'
import protocol from './protocol.json' with { type: 'json' }
import assert from 'node:assert/strict'
const dir = process.argv[2],
  streams = JSON.parse(readFileSync(join(dir, 'controllers.json')))
const result = {}
for (const name of protocol.search.held) {
  const rows = JSON.parse(gunzipSync(readFileSync(join(dir, name + '-test.gz'))))
  result[name] = streams.map(({ seed, state, checkpoint }) => {
    assert.equal(digest(state), checkpoint)
    const scores = rows.map((r) => ({
      block: r.key,
      fusion: evaluateRank(initial(), r),
      lexical: ndcg(r.lex, r.ideal),
      ...Object.fromEntries(Object.entries(state).map(([k, s]) => [k, evaluateRank(s.w, r)])),
    }))
    writeFileSync(join(dir, name + '-' + seed + '-scores.gz'), gzipSync(JSON.stringify(scores)))
    const means = Object.fromEntries(
      Object.keys(scores[0])
        .slice(1)
        .map((k) => [k, scores.reduce((n, r) => n + r[k], 0) / scores.length]),
    )
    const contrasts = Object.fromEntries(
      ['fusion', 'lexical', 'supervised', 'fixed'].map((k) => [
        k,
        paired(scores, (r) => r.recursive - r[k]),
      ]),
    )
    console.log(name, seed, scores.length, means)
    return {
      seed,
      checkpoint,
      queries: rows.length,
      means,
      contrasts,
      pass: Object.values(contrasts).every((d) => d.interval[0] > 0),
    }
  })
}
writeFileSync(join(dir, 'search.json'), summarize(result))
