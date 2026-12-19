import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { queue } from '../../engine/queue.mjs'
import { discover, calculate } from '../../engine/research.mjs'
import { contextFor } from '../../engine/context.mjs'
import { verify, pack } from '../../engine/record.mjs'
import { infer } from '../../web/plans.js'
import { initial, correction, transfer, reading } from '../../web/research-fixtures.js'
import { choose } from '../../engine/uct.mjs'
import assert from 'node:assert/strict'
const out = process.argv[2],
  real = JSON.parse(readFileSync(join(out, 'real.json')))
const protocol = JSON.parse(readFileSync('evals/memory/protocol.json'))
const src = (name, text, kind = 'Field note') =>
  reading(
    name,
    text,
    kind,
    'UCI Seoul Bike Sharing Demand · 10.24432/C5F62R · evaluator joins and day aggregates · 5–18 April 2018',
  )
const city = {
  question: 'Did daily rentals rise at Seoul between P1 and P2?',
  docs: [
    src('station', 'Seoul rental meter M42 recorded daily rentals between P1 and P2.'),
    src('map', 'M42 register totals in R82. P1 and P2 cover seven days each.'),
    src('totals', real.table, 'Table'),
    src('calendar', 'R82 zero codes count as measured days. Edition 1.'),
  ],
  amend: src(
    'operation',
    'R82 P1 row ' +
      real.index +
      ' marked 0 is outside operating days. Replaces edition 1 for these rows. Edition 2.',
    'Correction',
  ),
  queries: [
    'How did Seoul daily rentals change between P1 and P2?',
    'At Seoul, which period had higher daily rentals?',
    'Seoul rentals by day before and after the break',
  ],
  expected: real.truth,
}
const solar = {
  question: initial.question,
  docs: [3, 4, 7, 5].map((i) => initial.sources[i]),
  amend: correction,
  queries: [
    'At Juniper School, did solar output increase?',
    'How did daily output change at Juniper school?',
    'Juniper school solar production in kWh',
  ],
  expected: [10, 12.5, 12],
}
const duration = (fn) => {
  const t = performance.now(),
    value = fn()
  return [value, performance.now() - t]
}
const summarize = (xs) => {
  const list = xs.slice().sort((a, b) => a - b)
  return {
    count: list.length,
    p50: list[Math.ceil(0.5 * list.length) - 1],
    p95: list[Math.ceil(0.95 * list.length) - 1],
    total: list.reduce((a, b) => a + b, 0),
  }
}
const report = { protocol: protocol.version, cases: [], tiny: {} },
  tokenize = []
function score(question, docs, required, means) {
  const trace = discover(question, docs, { learn: true }),
    answer = calculate(docs, trace)
  const cited = trace.selected.map((i) => docs[i].text)
  const hits = required.filter((x) => cited.includes(x.text)).length
  const got = answer.current?.groups.map((g) => g.mean)
  return {
    status: answer.status,
    means: got,
    change: answer.current?.percent,
    correct:
      !!got && means.every((m, i) => Math.abs(m - got[i]) < 0.00001) && hits === required.length,
    recall: [hits, required.length],
    precision: [hits, cited.length],
    lookups: trace.log.length,
  }
}
async function run(name, data, size, place) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-eval-'))
  let db = queue(dir, 'study')
  const {
    docs,
    question,
    amend,
    expected: [base, next, end],
  } = data
  const record = { name, size, place }
  const seed = async (sources) => {
    const question = 'Preserve this evidence for independent review.'
    const r = db.create({
      question,
      sources,
      plan: { ...infer(question, sources), method: 'evidence' },
    })
    while (await db.tick()) {}
    assert.equal(db.get(r.id).status, 'complete')
    return r.id
  }
  const execute = async (p, mode = 'once') => {
    const sources = p.items.map((x) => x.source)
    const r = db.create(
      {
        question,
        sources,
        plan: { ...infer(question, sources), method: 'research', lesson: true, mode },
      },
      '',
      null,
      null,
      p,
    )
    while (await db.tick()) {}
    const run = db.get(r.id)
    assert.ok(verify(pack(run)))
    return { id: r.id, mean: run.steps.at(-1).artifact.result.current.groups[0].mean }
  }
  try {
    const corpus = []
    const clip =
      name === 'solar'
        ? initial.sources[0].text
        : 'Seoul daily rentals rose between P1 and P2 according to the report.'
    const filler = Array.from({ length: size }, (_, j) =>
      reading(
        'field ' + j,
        Array.from(
          { length: 170 },
          (_, i) =>
            'Inventory ' +
            j +
            ' batch ' +
            i +
            ' tracks rail insulation testing and mechanical seals in the depot. Inspect the mounting angle under steady preload.',
        ).join('\n'),
      ),
    )
    const copies = Array.from({ length: 16 }, (_, j) => reading('reprint ' + j, clip))
    const start = performance.now()
    const list = [...docs.slice(0, -1), ...copies, ...filler]
    list.splice(Math.floor(place * list.length), 0, docs.at(-1))
    for (let i = 0; i < list.length; i += 6) {
      const sources = list.slice(i, i + 6)
      await seed(sources)
      corpus.push(...sources)
    }
    record.ingestMs = performance.now() - start
    record.routes = {}
    const read = (p) => p.items.map((i) => i.source)
    for (const method of ['existing', 'lexical', 'dense', 'fusion', 'linked']) {
      const [metric, ms] = duration(() => {
        const sources =
          method === 'existing'
            ? db.knowledge.related(question).map((h) => h.source)
            : method === 'linked'
              ? read(db.search(question, { raw: true }))
              : db.retrieval
                  .rank(question, method)
                  .slice(0, 10)
                  .map((id) => db.retrieval.resolve(id).source)
        return score(question, sources, docs, [base, end])
      })
      record.routes[method] = { ...metric, ms }
    }
    const [first, firstMs] = duration(() => db.search(question))
    record.firstMs = firstMs
    record.labels = read(first).map((x) => x.label)
    record.bypass = first.search.rollouts === 0 && !first.search.prefix
    assert.ok(record.routes.linked.correct, JSON.stringify(record))
    const raw = [],
      cached = []
    for (let i = 0; i < 12; i++)
      for (const plain of i % 2 ? [true, false] : [false, true]) {
        const [s, ms] = duration(() => {
          const items = read(db.search(question, { raw: plain }))
          return score(question, items, docs, [base, end])
        })
        assert.ok(s.correct)
        ;(plain ? raw : cached).push(ms)
      }
    record.revisits = { raw: summarize(raw), cached: summarize(cached) }
    db.close()
    const [restart, coldMs] = duration(() => {
      db = queue(dir, 'study')
      return db.search(question)
    })
    record.restart = { coldMs, hit: restart.hit }
    record.followups = data.queries.map((q) => score(q, read(db.search(q)), docs, [base, end]))
    const original = await execute(restart, 'keep')
    const control = transfer.sources.slice(1, 6)
    await seed(control)
    const unrelated = () =>
      score(transfer.question, read(db.search(transfer.question)), control, [3, 4])
    const before = unrelated()
    const pending = db.search(question)
    db.search(question)
    db.retrieval.request(pending.key)
    const task = db.retrieval.pending()
    const change = performance.now()
    const changed = await seed([amend])
    record.oldBuildBlocked = !db.retrieval.commit(task, null)
    record.oldPlanCurrent = db.retrieval.plan(original.id).current
    assert.throws(() => db.retrieval.bind('stale', pending))
    const revised = db.search(question)
    const calculation = score(question, read(revised), [...docs, amend], [next, end])
    record.changed = calculation
    assert.ok(calculation.correct, JSON.stringify(calculation))
    const follow = db.archive.status(original.id)
    record.automaticRevision = follow.revision
    const current = db.get(follow.current)
    record.checked = [original.mean, current.steps.at(-1).artifact.result?.current?.groups[0].mean]
    assert.equal(follow.revision, 2, JSON.stringify(follow))
    assert.ok(verify(pack(current)))
    assert.ok(Math.abs(record.checked[1] - next) < 0.00001)
    record.correctionMs = performance.now() - change
    record.unrelated = [before.correct, unrelated().correct]
    const payload = read(revised),
      trace = discover(question, payload, { learn: true }),
      result = calculate(payload, trace)
    const { instruction, blocked } = contextFor(
      { question, sources: payload },
      trace.selected,
      result,
    )
    assert.ok(!blocked)
    tokenize.push({
      sources: [...corpus, ...control, amend].map((x) => x.text),
      selected: payload.map((x) => x.text),
      instruction,
    })
    record.trace = revised.search
    record.disk =
      statSync(join(dir, 'archive.sqlite')).size + statSync(join(dir, 'archive.sqlite-wal')).size
    db.remove(changed, true)
    assert.equal(
      db.search(question).items.some((x) => x.source.text === amend.text),
      false,
    )
    record.withdrawn = true
    report.cases.push(record)
    console.log(name, place, record.checked, record.revisits.cached.p50)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
for (const [name, scenario] of [
  ['solar', solar],
  ['seoul', city],
])
  for (const [size, place] of [
    [0, 0],
    [8, 0.5],
    [42, 0],
    [42, 0.5],
    [42, 1],
  ])
    await run(name, scenario, size, place)
const tokens = JSON.parse(
  execFileSync(join(process.env.OE_MUSE_HOME, 'env/bin/python'), ['-B', 'evals/memory/count.py'], {
    input: JSON.stringify(tokenize),
  }),
)
tokens.forEach((x, i) => (report.cases[i].tokens = x))
for (const method of ['exact', 'beam', 'greedy', 'random', 'uct']) {
  report.tiny[method] = protocol.seeds.map((seed) =>
    choose(
      [
        { id: 'rumor', rank: 9, cover: ['claim'] },
        { id: 'reprint', family: 'rumor', rank: 8, cover: ['claim'] },
        { id: 'manual', rank: 1, unlock: ['code'], cover: ['link'] },
        { id: 'erratum', via: ['code'], rank: 1, cover: ['correction', 'scope'], objection: true },
      ],
      { strategy: method, seed, capacity: 2, iterations: 96 },
    ),
  )
}
writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n')
