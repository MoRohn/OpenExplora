import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queue } from '../engine/queue.mjs'
import { infer } from '../web/plans.js'
import { transfer, initial, revised } from '../web/research-fixtures.js'
import { pack, verify } from '../engine/record.mjs'
import { choose, upper } from '../engine/uct.mjs'
import { contextFor } from '../engine/context.mjs'
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'archive-search-'))
  let q = queue(dir, 'test')
  t.after(() => {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const seed = async (sources) => {
    const question = 'Keep this document for a local review.'
    const r = q.create({
      question,
      sources,
      plan: { ...infer(question, sources), method: 'evidence' },
    })
    while (await q.tick()) {}
    return q.get(r.id)
  }
  return {
    q,
    seed,
    reopen() {
      q.close()
      q = queue(dir, 'test')
      return q
    },
  }
}
test('UCT widens, backs up once per simulation, ignores inaccessible edges and revisits no family', () => {
  const graph = [
    { id: 'decoy', rank: 4, cover: ['claim'] },
    { id: 'copy', family: 'decoy', rank: 3, cover: ['claim'] },
    { id: 'bridge', rank: 1, unlock: ['ref'], cover: ['link'] },
    {
      id: 'exception',
      via: ['ref'],
      objection: true,
      rank: 0,
      cover: ['correction', 'rule'],
      unlock: ['ref'],
    },
    { id: 'hidden', allowed: false, rank: 10, cover: ['answer'] },
  ]
  assert.equal(upper(10, { sum: 2, visits: 4 }, 1), 0.5 + Math.sqrt(Math.log(10) / 4))
  assert.equal(upper(1, { sum: 0, visits: 0 }), Infinity)
  assert.equal(choose([]).action, null)
  assert.equal(choose(graph, { depth: 0 }).action, null)
  const config = { depth: 2, iterations: 96, seed: 17 }
  const x = choose(graph, config)
  assert.deepEqual(x, choose(graph, config))
  assert.equal(x.visits, 96)
  assert.equal(
    x.alternatives.reduce((n, e) => n + e.visits, 0),
    96,
  )
  assert.equal(x.action, choose(graph, { ...config, strategy: 'exact' }).action)
  assert.equal(x.action, 'bridge')
  assert.equal(choose(graph, { strategy: 'greedy' }).action, 'decoy')
  assert.equal(choose(graph, { initial: graph.slice(0, 4) }).action, null)
})
test('a separate coverage link resolves a measurement, then an excluded span invalidates the plan', async (t) => {
  let { q, seed, reopen } = setup(t)
  for (const s of transfer.sources.slice(1, 6)) await seed([s])
  const res = q.search(transfer.question)
  assert.equal(res.items.length, 5)
  const sources = res.items.map((x) => x.source)
  const run = q.create(
    {
      question: transfer.question,
      sources,
      plan: { ...infer(transfer.question, sources), method: 'research', lesson: true },
    },
    '',
    null,
    null,
    res,
  )
  while (await q.tick()) {}
  const r = q.get(run.id)
  assert.equal(r.steps.at(-1).artifact.result.current.groups[0].mean, 3)
  assert.ok(verify(pack(r)))
  assert.ok(q.search(transfer.question).hit)
  q = reopen()
  assert.ok(q.search(transfer.question).hit)
  const rule = res.items.find((x) => x.role === 'rule')
  q.excludeSpan(rule.id)
  assert.equal(q.retrieval.plan(run.id).current, false)
  assert.throws(() => q.retrieval.resolve(rule.id))
  assert.ok(!q.search(transfer.question).items.some((x) => x.id === rule.id))
  q.remove(rule.run, true)
  assert.equal(q.get(run.id), null)
})
test('editions invalidate an in-flight plan and preserve replay of prior releases', async (t) => {
  const { q, seed } = setup(t)
  await seed(initial.sources)
  const x = q.search(initial.question)
  const sources = x.items.map((i) => i.source)
  const run = q.create(
    {
      question: x.question,
      sources,
      plan: { ...infer(x.question, sources), method: 'research', lesson: true },
    },
    '',
    null,
    null,
    x,
  )
  q.control(run.id, 'pause')
  await seed([revised.sources.at(-1)])
  q.control(run.id, 'resume')
  while (await q.tick()) {}
  assert.equal(q.get(run.id).status, 'stopped')
  const after = q.search(initial.question)
  assert.equal(after.hit, false)
  assert.ok(after.items.some((s) => s.role === 'correction'))
})
test('the line with a detached lead stays available and a source that cannot fit blocks review', () => {
  const d = {
    question: 'What changed?',
    sources: [
      {
        text:
          'Scope\n' + 'Long page\n'.repeat(180) + 'Probe lead detached.\n' + 'More\n'.repeat(40),
        label: 'Field',
        locator: 'June',
      },
    ],
  }
  assert.match(contextFor(d, [0]).instruction, /lead detached/)
  d.sources[0].text = 'a'.repeat(10000)
  assert.ok(contextFor(d, [0]).blocked)
})
test('a clean missing bridge and its withdrawal both leave zero interpretation unknown', async (t) => {
  const { q, seed } = setup(t)
  const originals = transfer.sources.slice(1, 6)
  const link = originals.splice(3, 1)
  await seed(originals)
  const check = () => {
    const p = q.search(transfer.question)
    assert.equal(p.search.checked, 'unavailable')
    assert.doesNotMatch(JSON.stringify(p), /Q26/)
  }
  check()
  const bridge = await seed(link)
  assert.equal(q.search(transfer.question).search.checked, 'supported')
  q.remove(bridge.id, true)
  check()
  assert.throws(
    () =>
      q.create({
        question: transfer.question,
        sources: link,
        plan: infer(transfer.question, link),
      }),
    /withdrawn/,
  )
})
test('rebuild never serves a partial chain, imports are isolated, rollback retains evidence', async (t) => {
  let { q, seed, reopen } = setup(t)
  const original = await seed(transfer.sources.slice(1, 6))
  const duplicate = q.create(original, '', null, original)
  const first = q.search(transfer.question)
  assert.equal(first.search.candidates, 5)
  assert.ok(first.items.every((x) => x.run === original.id))
  assert.notEqual(original.id, duplicate.id)
  q.rebuildMemory()
  assert.throws(() => q.search(transfer.question), /rebuilding/)
  q = reopen()
  assert.throws(() => q.search(transfer.question), /rebuilding/)
  while (q.seedMemory()) {}
  assert.deepEqual(q.search(transfer.question).selected, first.selected)
  q.rebuildMemory(true)
  q = reopen()
  assert.throws(() => q.search(transfer.question), /disabled/)
  assert.ok(verify(pack(q.get(original.id))))
  q.rebuildMemory()
  while (q.seedMemory()) {}
  assert.equal(q.search(transfer.question).search.checked, 'supported')
})
test('correction at intake revokes outstanding work before any checker steps', async (t) => {
  const { q, seed } = setup(t)
  await seed(initial.sources)
  const old = q.search(initial.question)
  q.search(initial.question)
  q.retrieval.request(old.key)
  const task = q.retrieval.pending()
  const sources = [revised.sources.at(-1)]
  q.create({
    question: initial.question,
    sources,
    plan: { ...infer(initial.question, sources), method: 'evidence' },
  })
  assert.throws(() => q.search(initial.question), /new correction/)
  assert.equal(q.retrieval.commit(task, null), false)
  assert.throws(() => q.retrieval.bind('stale', old))
  while (await q.tick()) {}
  assert.ok(q.search(initial.question).items.some((x) => x.role === 'correction'))
})
test('an exception without shared words is reopened and a numerical permutation stays distinct', async (t) => {
  const { q, seed } = setup(t)
  const [site, ...rest] = transfer.sources.slice(1, 6)
  await seed([{ ...site, text: site.text + '\nProbe lead detached.' }, ...rest])
  const answer = q.search(transfer.question)
  assert.match(answer.blocked, /objection/)
  assert.ok(answer.items.some((x) => x.start === 2 && x.role === 'objection'))
  const table = rest[1]
  await seed([{ ...table, text: table.text.replace('1,4', '1,0').replace('2,0', '2,4') }])
  assert.equal(q.search(transfer.question).items.filter((x) => x.role === 'table').length, 2)
})
test('a simple question bypasses both extras while seeded UCT can lose under tight budgets', async (t) => {
  const { q, seed } = setup(t)
  await seed(transfer.sources.slice(1, 6))
  const answer = q.search(transfer.question, { strategy: 'uct', trial: true })
  assert.equal(answer.search.rollouts, 0)
  assert.equal(answer.search.prefix, null)
  const a = [
    { id: 'first', rank: 1, cover: ['site'] },
    { id: 'challenge', objection: true, rank: 2, cover: [] },
  ]
  assert.equal(choose(a, { iterations: 1 }).action, 'challenge')
  assert.equal(choose(a, { strategy: 'exact' }).action, 'first')
  assert.equal(choose(a, { deadline: 0 }).action, null)
  assert.ok(choose(a, { iterations: 1e6 }).rollouts <= 96)
})
test('public queues have no private memory', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'public-memory-'))
  const q = queue(dir, 'test', true)
  t.after(() => {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(q.retrieval, null)
})
test('scaled units preserve relative direction, row-level exception and table boundaries', async (t) => {
  const { q, seed } = setup(t)
  const [site, map, daily, link, rule] = transfer.sources.slice(1, 6)
  const numbers = Array.from({ length: 180 }, (_, j) =>
    ['B19', j < 90 ? 'A1' : 'A2', 1 + (j % 90), j === 43 ? 0 : 4000].join(','),
  )
  await seed([
    site,
    { ...map, text: map.text.replace('four days', '90 days') },
    { ...daily, text: ['Dataset,Window,Row,litres', ...numbers].join('\n') },
    link,
    rule,
  ])
  const amend = {
    ...rule,
    kind: 'Correction',
    text: 'Q26 A1 row 44 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.',
  }
  await seed([amend])
  const p = q.search(transfer.question)
  assert.equal(p.search.checked, 'supported')
  const sources = p.items.map((x) => x.source)
  const r = q.create(
    {
      question: p.question,
      sources,
      plan: { ...infer(p.question, sources), method: 'research', lesson: true },
    },
    '',
    null,
    null,
    p,
  )
  while (await q.tick()) {}
  const run = q.get(r.id),
    calc = run.steps.at(-1).artifact.result
  assert.equal(calc.current.percent, 0)
  assert.equal(calc.missed[0].line, 45)
  const context = contextFor(run, run.steps[1].artifact.trace.selected, calc)
  assert.match(context.instruction, /45 B19,A1,44,0/)
  assert.match(context.instruction, /181 B19,A2,90,4000/)
  assert.ok(verify(pack(run)))
})
test('an equivalent unit conversion leaves the measured change identical', async (t) => {
  const { q, seed } = setup(t)
  const docs = transfer.sources.slice(1, 6)
  const daily = docs[2]
  const litres = { ...daily, text: daily.text.replace('m³', 'litres').replace(/,4$/gm, ',4000') }
  const compare = async (sources) => {
    const question = transfer.question
    const input = await seed(sources)
    const p = q.search(question)
    const used = p.items.map((x) => x.source)
    const task = q.create(
      {
        question,
        sources: used,
        plan: { ...infer(question, used), method: 'research', lesson: true },
      },
      '',
      null,
      null,
      p,
    )
    while (await q.tick()) {}
    const result = q.get(task.id).steps.at(-1).artifact.result
    q.remove(input.id)
    return result.current
  }
  const a = await compare(docs)
  const b = await compare(docs.map((s) => (s === daily ? litres : s)))
  assert.equal(a.percent, b.percent)
  assert.equal(b.groups[0].mean, 1000 * a.groups[0].mean)
})
