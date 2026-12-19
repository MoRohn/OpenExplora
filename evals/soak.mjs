// Real elapsed time in a disposable store. Does not adjust host power or login settings.
import { queue } from '../engine/queue.mjs'
import { infer } from '../web/plans.js'
import { stages } from '../web/continuous-fixtures.js'
import { pack, verify } from '../engine/record.mjs'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
const duration = Number(process.env.OE_SOAK_SECONDS || 86400)
assert(Number.isFinite(duration) && duration >= 30)
const dir = mkdtempSync(join(tmpdir(), 'oe-soak-'))
let q = queue(dir, 'soak')
const db = new DatabaseSync(join(dir, 'archive.sqlite'), { readOnly: true })
const start = Date.now()
const add = (index, mode = 'once') => {
  const x = stages[index]
  return q.create({ ...x, plan: { ...infer(x.question, x.sources), mode } }).id
}
const pulse = () => db.prepare('select count(*) n from attempts').get().n
async function drain() {
  let steps = 0
  while (await q.tick()) assert(++steps < 50, 'Unexpected work loop')
}
try {
  const root = add(0, 'keep')
  await drain()
  assert.equal(q.archive.status(root).revision, 1, 'Check AC power, disk and thermal state')
  let quiet = pulse(),
    last = Date.now(),
    gap = 0,
    stage = 1
  function log() {
    console.log(
      JSON.stringify({
        epoch: Date.now(),
        seconds: (Date.now() - start) / 1000,
        revision: q.archive.status(root).revision,
        attempts: pulse(),
        maxGapMs: gap,
        peakParentKiB: process.resourceUsage().maxRSS,
        ram: totalmem(),
        remaining: q.remaining(),
      }),
    )
  }
  log()
  while (Date.now() - start < duration * 1000) {
    await wait(Math.min(15000, duration * 100))
    const t = Date.now()
    gap = Math.max(gap, t - last)
    last = t
    if (stage < 3 && t - start >= (duration * 1000 * stage) / 3) {
      assert.equal(pulse(), quiet)
      add(stage++)
      if (stage === 2) {
        q.close()
        q = queue(dir, 'soak')
      }
      await drain()
      assert.equal(
        q.archive.status(root).revision,
        stage,
        'Expected a new verified result. Check the host pressure state.',
      )
      quiet = pulse()
      log()
    } else {
      await drain()
      assert.equal(pulse(), quiet)
    }
  }
  assert.equal(q.archive.status(root).revision, 3)
  for (const row of q.archive.status(root).history)
    assert(verify(pack(q.get(row.id))).assembly.verified)
  log()
} finally {
  q.close()
  db.close()
  rmSync(dir, { recursive: true, force: true })
}
