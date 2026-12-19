// Re-run the frozen packet through the production intake budget, then remove
// only our throwaway links. No download is allowed. Never write to OE_MUSE_HOME.
import { assistant, spec } from '../../engine/model.mjs'
import { cases } from './locked.mjs'
import { mkdtempSync, mkdirSync, symlinkSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { roleOf, traceOf } from '../../web/provenance.js'
import assert from 'node:assert/strict'
const home = mkdtempSync(join(tmpdir(), 'oe-check-'))
const root = realpathSync(process.env.OE_MUSE_HOME)
const model = assistant(home, home)
const results = []
try {
  symlinkSync(join(root, 'env'), join(home, 'env'), 'dir')
  mkdirSync(join(home, spec.revision))
  for (const file of Object.keys(spec.files)) {
    const name = join(spec.revision, file)
    symlinkSync(realpathSync(join(root, name)), join(home, name))
  }
  assert.ok(model.status().installed)
  // Same capability check as Local workspace, without running the installer.
  const data = {}
  const { resident } = await import('../../engine/resident.mjs')
  const { tasks } = await import('../../engine/requests.mjs')
  const worker = resident(home, spec.revision)
  try {
    const res = await worker.read(
      {
        text: 'Return exactly this JSON object and nothing else: {"test":"packing"}',
        limit: tasks.test,
      },
      90000,
      data,
    )
    assert.equal(JSON.parse(res.text).test, 'packing')
  } finally {
    await worker.stop()
  }
  let first
  for (const [id, question, sources, truth] of cases) {
    const r = await model.run('explore', {
      question,
      sources,
      plan: { method: 'evidence', seconds: 90 },
    })
    const v = r.reading
    const pass = truth
      ? v?.value === truth[0] && v.unit === truth[1] && v.source === truth[2]
      : v?.unknown === true
    results.push({ id, pass, trace: traceOf({ model: r }) })
    first ??= r
    writeFileSync(process.argv[2], JSON.stringify({ capability: data, results }, null, 2))
  }
  const role = roleOf({ model: first })
  await model.run('remove')
  assert.equal(model.status().installed, false)
  assert.equal(roleOf({ model: first }), role)
  await assert.rejects(model.run('explore', {}), /install/i)
  writeFileSync(
    process.argv[2],
    JSON.stringify({ capability: data, results, removed: true }, null, 2),
  )
  assert.ok(results.every((r) => r.pass))
} finally {
  await model.close()
  rmSync(home, { recursive: true, force: true })
}
