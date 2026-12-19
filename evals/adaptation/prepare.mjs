import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { words, embed } from '../../engine/cartridge.mjs'
import { slate } from '../../engine/ranking.mjs'
import sources from './sources.json' with { type: 'json' }
const hash = (x) => createHash('sha256').update(x).digest('hex')
const dir = process.argv[2]
for (const name of process.argv.slice(3)) {
  const zip = join(dir, name + '.zip')
  if (hash(readFileSync(zip)) !== sources[name][1]) throw Error('Changed ' + name)
  const lines = (file) =>
    execFileSync('unzip', ['-p', zip, name + '/' + file], {
      maxBuffer: 500000000,
      encoding: 'utf8',
    })
      .trim()
      .split(/\r?\n/)
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE VIRTUAL TABLE f USING fts5(body,id UNINDEXED);BEGIN')
  const put = db.prepare('INSERT INTO f VALUES(?,?)')
  const docs = new Map()
  for (const line of lines('corpus.jsonl')) {
    const { _id, text, title } = JSON.parse(line)
    const body = (title + ' ' + text).trim()
    docs.set(_id, body)
    put.run(body, _id)
  }
  db.exec('COMMIT')
  const find = db.prepare('SELECT id FROM f WHERE f MATCH ? AND id!=? ORDER BY rank,id LIMIT 80')
  const vectors =
    docs.size > 12000
      ? []
      : [...docs]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([id, s]) => [id, Float32Array.from(embed(s))])
  const queries = new Map(
    lines('queries.jsonl').map((line) => {
      const { _id, text } = JSON.parse(line)
      return [_id, text.slice(0, 2000)]
    }),
  )
  const seen = new Set()
  for (const split of ['scifact', 'nfcorpus'].includes(name) ? ['test', 'train'] : ['test']) {
    const rel = new Map()
    for (const line of lines('qrels/' + split + '.tsv').slice(1)) {
      const [q, id, r] = line.split('\t')
      if (+r <= 0) continue
      if (!rel.has(q)) rel.set(q, new Map())
      rel.get(q).set(id, +r)
    }
    const rows = []
    for (const [q, labels] of rel) {
      const text = queries.get(q),
        key = hash(words(text).join(' '))
      if (seen.has(key)) continue
      seen.add(key)
      const terms = words(text)
        .filter((x) => x.length > 1)
        .slice(0, 30)
      const lex = terms.length
        ? find.all(terms.map((t) => '"' + t + '"').join(' OR '), q).map((r) => r.id)
        : []
      const v = embed(text)
      const dense = !terms.length
        ? []
        : vectors
            .filter(([id]) => id !== q)
            .map(([id, x]) => {
              let dot = 0
              for (let i = 0; i < 96; i++) dot += x[i] * v[i]
              return { id, dot }
            })
            .sort((a, b) => b.dot - a.dot)
            .slice(0, 80)
            .map((r) => r.id)
      const { ids, features } = slate(text, lex, dense, (id) => docs.get(id))
      rows.push({
        key,
        features,
        labels: ids.map((id) => labels.get(id) || 0),
        ideal: [...labels.values()].sort((a, b) => b - a).slice(0, 10),
        lex: lex.slice(0, 10).map((id) => labels.get(id) || 0),
      })
    }
    console.log(name, split, docs.size, rows.length)
    writeFileSync(
      join(dir, name + '-' + split + '.gz'),
      gzipSync(JSON.stringify(rows), { level: 1 }),
    )
  }
  db.close()
}
