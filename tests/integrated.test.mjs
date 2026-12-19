import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { queue } from '../engine/queue.mjs'
import { pack, verify, hash } from '../engine/record.mjs'
import { routePlan } from '../web/guide.js'
import { register } from '../evals/integrated/flow.mjs'
import { contextFor } from '../engine/context.mjs'
import { discover, calculate } from '../engine/research.mjs'
import { academic } from '../engine/academic.mjs'
import { evidenceGraph } from '../engine/evidence-graph.mjs'
import { replaces } from '../engine/outlook.mjs'
import { documents } from '../web/outputs.js'
import { studyPanel } from '../web/exhibit.js'

function harness(t) {
  const dir = mkdtempSync(join(tmpdir(), 'research-'))
  const open = () => queue(dir, 'test', false, { pressure: () => '' })
  let q = open()
  const path = join(dir, 'archive.sqlite')
  const db = new DatabaseSync(path)
  t.after(() => {
    db.close()
    q.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    dir,
    path,
    get q() {
      return q
    },
    db,
    restart() {
      q.close()
      q = open()
    },
    async drain() {
      let n = 0
      while (await q.tick()) if (++n > 64) throw Error('Wake loop')
    },
    async run({ question, sources }, method = 'research', mode = 'once') {
      const plan = {
        ...routePlan(question, sources),
        brief: true,
        method,
        mode,
        study: 'research/1',
        focus: '<private>',
      }
      const { id } = q.create({ question, sources, plan })
      await this.drain()
      const r = q.get(id)
      assert.equal(r.status, 'complete', r.reason)
      verify(pack(r))
      return r
    },
  }
}
test('original strict probe', () =>
  execFileSync(process.execPath, ['evals/integrated/OpenExplora_Evidence_Probe.mjs', '--strict']))
test('all original spans survive reordering, duplicate labels, sparse prose and conflict controls', () => {
  const d = register(90)
  for (const s of d.sources) s.label = 'Duplicate'
  d.sources[0].text +=
    Array.from(
      { length: 310 },
      (_, i) =>
        ' Local archive ' + String.fromCharCode(65 + (i % 26), 65 + Math.floor(i / 26)) + '.',
    ).join('') + ' Except during maintenance.'
  d.sources.reverse()
  const check = () => {
    const t = discover(d.question, d.sources, { integrated: true, learn: true, strategy: 'uct' })
    const c = calculate(d.sources, t)
    return { t, c, p: contextFor(d, t.selected, c, true, t) }
  }
  const { t, c, p } = check()
  assert.equal(c.current?.percent, -50)
  assert.ok(t.inspection.log.some((x) => x.tree?.visits))
  assert.ok(!p.blocked, p.blocked)
  assert.match(p.instruction, /Except during maintenance/)
  assert.match(p.instruction, /Dataset,Window,Row,L/)
  assert.match(p.instruction, /FirstQuarter2025,2,0/)
  assert.match(p.instruction, /missing telemetry/)
  for (const x of p.packet.included)
    assert.equal(
      hash(d.sources[x.source].text.split('\n')[x.line - 1].slice(x.start, x.end)),
      x.sha256,
    )
  d.sources.at(-1).text += ' Never exclude this qualification ' + 'q'.repeat(6000)
  assert.match(check().p.blocked, /span\/1/)
  d.sources[3].text = d.sources[3].text.replace('Row,L', 'Row,')
  assert.ok(!check().c.current)
  assert.match(contextFor(d, [3]).blocked, /units/)
  const bad = register()
  bad.sources.push({
    ...bad.sources[4],
    text: bad.sources[4].text.replace('Edition 1', 'Edition 2'),
  })
  assert.equal(
    calculate(bad.sources, discover(bad.question, bad.sources, { learn: true, integrated: true }))
      .status,
    'conflict',
  )
})
test('back up, reindex and restore, verify all numbers, narrative and approved lines', async (t) => {
  const h = harness(t),
    r = await h.run(register(90, 100))
  const pkg = pack(r)
  assert.equal(pkg.format, 'openexplora/5')
  assert.equal(r.study.claims[0].value, -50)
  assert.ok(documents(pkg)['study.json'])
  assert.ok(!studyPanel(r).includes('<private>'))
  for (const change of [
    (x) => (x.study.claims[0].run = 'other'),
    (x) => (x.study.claims[1].unit = 'kg'),
    (x) => x.study.claims[0].groups.reverse(),
    (x) => (x.study.claims[0].groups[0].excluded = []),
    (x) => (x.study.decision = 'Proved a cause'),
  ]) {
    const copy = structuredClone(r)
    change(copy)
    assert.throws(() => verify(pack(copy)))
  }
  const request = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'read_original', arguments: { run: r.id, position: 2, line: 3 } },
  }
  assert.ok(academic(h.db, new Set())(request).error)
  const read = academic(h.db, new Set([r.id]))
  assert.match(read(request).result.content[0].text, /FirstQuarter2025/)
  assert.match(
    execFileSync(process.execPath, ['tools/originals.mjs', h.path, r.id], {
      input: JSON.stringify(request) + '\n',
      encoding: 'utf8',
    }),
    /FirstQuarter2025/,
  )
  const graph = h.q.graph.inspect(r.id)
  assert.ok(graph.nodes.some((x) => x.type === 'claim'))
  h.db.exec('BEGIN;DELETE FROM research_nodes;ROLLBACK')
  h.q.graph.rebuild()
  assert.equal(h.q.graph.inspect(r.id).nodes.length, graph.nodes.length)
  h.db.exec("VACUUM INTO '" + join(h.dir, 'backup.sqlite').replaceAll("'", "''") + "'")
  const backup = new DatabaseSync(join(h.dir, 'backup.sqlite'))
  backup.exec(
    'DROP TABLE research_edges;DROP TABLE research_nodes;DROP TABLE research_schema;CREATE TABLE research_edges(broken TEXT)',
  )
  assert.throws(() => evidenceGraph(backup, h.q.get))
  assert.ok(!backup.prepare("SELECT 1 FROM sqlite_master WHERE name='research_nodes'").get())
  backup.exec('DROP TABLE research_edges')
  evidenceGraph(backup, h.q.get).rebuild()
  verify(pack(JSON.parse(backup.prepare('SELECT record FROM runs WHERE id=?').get(r.id).record)))
  backup.close()
  h.restart()
  const span = h.db.prepare('SELECT id FROM memory_spans WHERE run=? AND pos=2 LIMIT 1').get(r.id)
  h.q.excludeSpan(span.id)
  assert.ok(read(request).error)
})
test('only the exact series reopens, including after restart and duplicate arrival', async (t) => {
  const h = harness(t),
    question = 'When should I trust a learned forecast over a simple baseline?'
  const sources = [
    {
      label: 'Gauge',
      locator: 'station',
      kind: 'Text',
      text:
        'Year,depth mm\n' +
        Array.from({ length: 20 }, (_, i) => [1990 + i, i + 5].join(',')).join('\n'),
    },
  ]
  const a = await h.run({ question, sources }, 'outlook', 'keep')
  const b = await h.run(
    { question, sources: [{ ...sources[0], text: sources[0].text.replace('mm', 'cm') }] },
    'outlook',
    'keep',
  )
  h.restart()
  const source = {
    ...sources[0],
    kind: 'Correction',
    locator: 'Series revision ' + a.sources[0].sha256,
    text: sources[0].text.replace('2009,24', '2009,1'),
  }
  assert.ok(!replaces(a.sources[0], { ...source, text: source.text.replace('mm', 'cm') }))
  const run = () => h.run({ question, sources: [source] }, 'outlook')
  const c = await run()
  const next = h.q.archive.status(a.id)
  assert.equal(next.revision, 2, JSON.stringify(next))
  const child = h.q.get(next.current)
  assert.equal(child.lineage.inputs[0].run, c.id)
  assert.equal(child.study.snapshot !== a.study.snapshot, true)
  assert.equal(
    child.study.sensitivity.errors.at(-1).selected,
    a.study.sensitivity.errors.at(-1).selected,
  )
  assert.equal(h.q.graph.inspect(child.id).prior.id, a.id)
  assert.ok(h.q.graph.inspect(c.id).descendants.includes(child.id))
  assert.ok(h.db.prepare('SELECT 1 FROM memory_block WHERE digest=?').get(a.sources[0].sha256))
  assert.equal(h.q.archive.status(b.id).revision, 1)
  await run()
  assert.equal(h.q.archive.status(a.id).history.length, 2)
  h.restart()
  verify(pack(h.q.get(child.id)))
  const tampered = structuredClone(child)
  tampered.lineage.previous.text += '\n'
  assert.throws(() => verify(pack(tampered)))
})

test('ten printings across runs form one origin, irrelevant copies do not change the claim', async (t) => {
  const h = harness(t)
  for (let i = 0; i < 2; i++) {
    const sources = Array.from({ length: 5 }, (_, j) => ({
      text: 'Bulletin copy ' + (5 * i + j) + '. No instrument.',
      locator: 'origin=report-52',
      kind: 'Text',
      label: 'Mirror',
    }))
    const r = await h.run({ question: 'Which bulletin supports this observation?', sources })
    assert.equal(h.q.graph.inspect(r.id).origins, 1)
    assert.equal(r.study.claims.length, 0)
  }
  assert.equal(
    h.db.prepare("SELECT count(*) n FROM research_edges WHERE relation='duplicates'").get().n,
    9,
  )
})
test('an explicit register amendment traverses the crosswalk once', async (t) => {
  const h = harness(t),
    d = register(20)
  const revised = d.sources.pop()
  const first = await h.run(d, 'research', 'keep')
  assert.notEqual(first.study.claims[0].value, -50)
  await h.run({ question: 'Is there an amendment?', sources: [{ ...revised, kind: 'Correction' }] })
  const updated = h.q.archive.status(first.id)
  assert.equal(updated.revision, 2)
  assert.equal(h.q.get(updated.current).study.claims[0].value, -50)
  verify(pack(h.q.get(updated.current)))
})
test('permissioned policy checkpoints never include private extracts, survive a restart and forget excluded inputs', async (t) => {
  const h = harness(t)
  h.q.lessons.set('enabled', 'yes')
  let first
  for (let i = 0; i < 4; i++) {
    const d = register(4 + i)
    for (const s of d.sources) s.locator = 'Original notebook ' + i
    const r = await h.run(d)
    first ??= r.id
  }
  assert.ok(h.q.lessons.status().research.due)
  assert.ok(h.q.lessons.optimize().next)
  assert.ok(
    !JSON.stringify(h.db.prepare('SELECT * FROM research_examples').all()).includes('Firth'),
  )
  h.restart()
  assert.equal(h.q.lessons.status().research.windows, 1)
  h.q.lessons.revoke(first)
  assert.equal(h.q.lessons.status().research.windows, 0)
  assert.equal(h.q.lessons.status().research.examples, 3)
})

test('the feedback trial is optional, deterministic and included in replay after correction', async (t) => {
  const h = harness(t)
  const sources = [
    {
      label: 'Gauge',
      kind: 'Table',
      locator: 'Original readings',
      text:
        'Hour,flow L\n' +
        Array.from({ length: 52 }, (_, i) => [i * 6, (i % 5) + 0.1 * i].join(',')).join('\n'),
    },
  ]
  const question = 'Can we forecast the next six-hour reading?'
  const plan = {
    ...routePlan(question, sources),
    method: 'outlook',
    brief: true,
    mode: 'keep',
    study: 'research/1',
    feedback: 'feedback/1',
  }
  const { id } = h.q.create({ question, plan, sources })
  await h.drain()
  const r = h.q.get(id),
    pkg = pack(r)
  verify(pkg)
  const f = r.steps.at(-1).artifact.feedback
  assert.equal(f.rows[0].prior, r.steps[0].artifact.trial.prior)
  assert.equal(f.rows[0].value, r.steps[0].artifact.trial.value)
  assert.match(documents(pkg)['feedback.csv'], /Prior state digest/)
  const fake = structuredClone(pkg)
  fake.record.steps.at(-1).artifact.feedback.rows[3].value += 3
  fake.sha256 = hash(JSON.stringify(fake.record))
  assert.throws(() => verify(fake), /Experiment differs/)
  assert.equal(h.q.lessons.inspect(id).state, 'eligible')
  await h.run(
    {
      question,
      sources: [
        {
          ...sources[0],
          kind: 'Correction',
          locator: 'Series revision ' + r.sources[0].sha256,
          text: sources[0].text.replace(/,[^,]+$/, ',999'),
        },
      ],
    },
    'outlook',
  )
  assert.equal(h.q.lessons.inspect(id).state, 'excluded')
  h.restart()
  const next = h.q.get(h.q.archive.status(id).current)
  verify(pack(next))
  const revision = next.steps.at(-1).artifact.feedback
  assert.equal(revision.rows.at(-1).prior, f.rows.at(-1).prior)
  assert.notEqual(revision.next.prior, f.next.prior)
})
test('mixed original sources enter the permissioned shadow trial and shared evidence blocks reuse', async (t) => {
  const h = harness(t)
  h.q.lessons.set('enabled', 'yes')
  for (let i = 0; i < 4; i++) {
    const d = register(4 + i)
    for (const s of d.sources) s.locator = 'Field notes ' + i
    if (i % 2) d.sources.splice(1, 1)
    await h.run(d)
  }
  const status = h.q.lessons.status()
  assert.equal(status.research.examples, 4)
  const result = h.q.lessons.optimize()
  assert.equal(result.accepted, false)
  assert.ok(result.failures.includes('shared evidence'))
  assert.equal(result.next.n, 2)
  assert.equal(h.q.lessons.status().research.latest.trained, 0)
})

test('disjoint checked registers train balanced shadow actions and retain no raw source text', async (t) => {
  const h = harness(t)
  h.q.lessons.set('enabled', 'yes')
  for (let i = 0; i < 4; i++) {
    const d = register(5 + i)
    if (i % 2) d.sources.splice(1, 1)
    for (const s of d.sources) {
      s.text = s.text
        .replaceAll('G83', 'G' + (90 + i))
        .replaceAll('C44', 'C' + (50 + i))
        .replaceAll('T43', 'T' + (70 + i))
      s.locator = 'Notebook ' + i
    }
    d.sources.push({
      text: 'Regional rain totals reported independently for district ' + i,
      locator: 'Local bulletin ' + i,
      kind: 'Text',
      label: 'Rainfall',
    })
    await h.run(d)
  }
  h.q.lessons.optimize()
  const result = h.q.lessons.status().research.latest
  assert.equal(result.trained, 2)
  assert.ok(result.gradient > 0)
  assert.ok(result.ranking.signal > 0)
  assert.equal(result.ranking.state, undefined)
  assert.doesNotMatch(
    JSON.stringify(h.db.prepare('SELECT * FROM research_examples').all()),
    /Firth|Rainfall|Notebook/,
  )
  h.restart()
  assert.deepEqual(h.q.lessons.status().research.latest, result)
})
