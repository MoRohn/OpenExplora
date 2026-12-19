import { queue } from '../../engine/queue.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pack, verify } from '../../engine/record.mjs'
import { routePlan } from '../../web/guide.js'
import assert from 'node:assert/strict'
export const question = 'How did the mean change in T43?'
export const sheet =
  'Register,As of,Period,Row,kWh,Status\nT43,2026-12-15,A,1,6,final\nT43,2026-12-15,A,2,0,provisional\nT43,2026-12-15,B,1,3,final\nT43,2026-12-15,B,2,3,final'
export const old = 'T43 Edition 1. Include provisional observations. Effective 2026-12-01.'
export const amendment =
  'T43 Edition 2. Discard provisional observations. Effective 2026-12-14. Replaces edition 1.'
export function input(texts, q = question, kind = 'Field note') {
  const sources = texts.map((text, i) => ({
    text,
    label: 'Record ' + (i + 1),
    kind,
    locator: 'page ' + (i + 1) + '|origin=desk',
  }))
  return { question: q, sources, plan: { ...routePlan(q, sources), mode: 'once', brief: true } }
}
export async function history(copies = 2) {
  const dir = mkdtempSync(join(tmpdir(), 'dated-'))
  let day = Date.parse('2026-12-15T12:00Z')
  const open = () => queue(dir, 'local', false, { clock: () => day, pressure: () => '' })
  let q = open()
  const checks = []
  async function finish(id) {
    let count = 0
    while (await q.tick()) if (++count > 200) throw Error('wake loop')
    const r = q.get(id)
    assert.equal(r.status, 'complete', r.reason)
    verify(pack(r))
    return r
  }
  const run = async (...texts) => finish(q.create(input(texts)).id)
  const find = (params = {}) => q.dated({ question, ...params })
  function test(label, d, expect) {
    const a = d?.current
    assert.ok(a, label)
    const v = a.result
    assert.equal(v?.percent ?? null, expect, label)
    if (expect === null) {
      assert.equal(a.alternatives.length, 2)
      assert.deepEqual(
        a.alternatives.map((v) => v.percent),
        [0, -50],
      )
    } else {
      assert.deepEqual(
        v.groups.map((g) => g.count),
        [expect ? 1 : 2, 2],
      )
      assert.deepEqual(
        v.groups.map((g) => g.mean),
        [expect ? 6 : 3, 3],
      )
      assert.equal(a.active.length, 1)
    }
    checks.push(label)
    return a
  }
  try {
    const start = performance.now()
    const first = await run(sheet)
    assert.equal(first.plan.method, 'register')
    test('missing edition', find(), null)
    await run(old)
    const base = await run(sheet, old)
    test('Tuesday', find(), 0)
    const firstMs = performance.now() - start
    day = Date.parse('2026-12-18T14:00Z')
    const other = await run(sheet.replaceAll('T43', 'B12'), old.replace('T43', 'B12'))
    const neighbor = find({ id: other.id }).current.snapshot
    const id = q.create(input([amendment])).id
    assert.ok(find().blocked)
    q.close()
    q = open()
    assert.ok(find().blocked)
    await finish(id)
    const revised = test('mid-run amendment after restart', find(), -50)
    assert.equal(neighbor, find({ id: other.id }).current.snapshot)
    test('Tuesday known time', find({ question: 'What was known on Tuesday about T43?' }), 0)
    test(
      'Friday applied time',
      find({ question: 'What applied on Tuesday using Friday’s information for T43?' }),
      -50,
    )
    test('historical', find({ id: base.id, historical: true }), 0)
    test('past knowledge', find({ known: '2026-12-15' }), 0)
    test('retroactive', find({ at: '2026-12-15', known: '2026-12-18' }), -50)
    test('temporary exclusion', find({ except: revised.active[0] }), 0)
    test('unmodified', find(), -50)
    for (let i = 0; i < copies; i += 10) await run(...Array(Math.min(10, copies - i)).fill(old))
    q.close()
    const cold = performance.now()
    q = open()
    const after = test('mirrors and cold reset', find(), -50)
    const coldMs = performance.now() - cold
    assert.equal(
      after.evidence.find((e) => e.id === after.superseded[0]).handles.length,
      copies + 2,
    )
    for (let k = 0; k < 5; k++)
      await finish(q.create(input([amendment], question, 'Generated summary')).id)
    assert.equal(find().current.evidence.find((e) => e.id === after.active[0]).handles.length, 1)
    const elapsed = Array.from({ length: 100 }, () => {
      const t = performance.now()
      assert.equal(find().current.result.percent, -50)
      return performance.now() - t
    }).sort((a, b) => a - b)
    const handle = after.active[0]
    assert.equal(q.knowledge.reopen(handle).source.text, amendment)
    q.remove(id)
    assert.equal(q.knowledge.reopen(handle), null)
    test('amendment removed', find(), 0)
    await run(amendment.replace('T43', 'B12'))
    test('other scope', find(), 0)
    await run(amendment)
    test('restored', find(), -50)
    await run(amendment.replace('Discard', 'Include'))
    test('contradictory editions', find(), null)
    const db = new DatabaseSync(join(dir, 'archive.sqlite'))
    const pages = db.prepare('PRAGMA page_count').get().page_count
    db.close()
    return {
      checks,
      copies,
      firstMs,
      coldMs,
      warmMs: { p50: elapsed[49], p95: elapsed[94] },
      pages,
    }
  } finally {
    q.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
if (import.meta.main) console.log(JSON.stringify(await history(100), null, 2))
