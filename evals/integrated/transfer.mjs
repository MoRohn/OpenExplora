// Negative transfer control. Deliberately unbalanced stream in an isolated
// policy database. Training here is explicitly synthetic and opt-in by command.
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import {
  policyLedger,
  blank,
  suggest,
  features,
  qualify,
  replay,
} from '../../engine/research-policy.mjs'
import { seal } from '../../engine/governor.mjs'
import { discover, calculate } from '../../engine/research.mjs'
import { caseOf } from './learning.mjs'
const truth = (d) =>
  calculate(d.sources, discover(d.question, d.sources, { integrated: true, learn: true }))
if (process.argv[2] === '--inference') {
  const w = JSON.parse(readFileSync('checkpoint.json'))
  console.log(JSON.stringify([2, 0].map((i) => suggest(w, features(caseOf(i, 707).sources)))))
} else {
  const root = mkdtempSync(join(tmpdir(), 'policy-diagnostic-'))
  const db = new DatabaseSync(join(root, 'training.sqlite'))
  try {
    const store = policyLedger(db)
    for (const i of [2, 3, 6, 7]) {
      const d = caseOf(i, 700 + i)
      store.append({ ...d, id: String(i), steps: [{ artifact: { result: truth(d) } }] }, seal(d))
    }
    const window = store.optimize(),
      w = store.checkpoint()
    assert.equal(window.accepted, false)
    assert.ok(window.failures.includes('missing coverage'))
    assert.deepEqual(w, blank())
    const cwd = mkdtempSync(join(tmpdir(), 'inference-only-'))
    let actions
    try {
      writeFileSync(join(cwd, 'checkpoint.json'), JSON.stringify(w))
      actions = JSON.parse(
        execFileSync(
          process.execPath,
          [
            '--permission',
            '--allow-fs-read=.',
            ...['engine', 'evals/integrated'].map(
              (p) => '--allow-fs-read=' + join(process.cwd(), p),
            ),
            fileURLToPath(import.meta.url),
            '--inference',
          ],
          { cwd, env: { HOME: cwd } },
        ),
      )
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
    assert.deepEqual(actions, ['backtrack', 'backtrack'])
    const rows = [2, 0].map((i) => {
      const d = caseOf(i, 707)
      return replay(d, truth(d))
    })
    const test = qualify(blank(), w, rows, rows)
    assert.equal(test.accepted, false)
    const unsafe = blank()
    unsafe[4][0] = 5
    const guard = qualify(blank(), unsafe, rows, rows)
    assert.ok(guard.failures.includes('premature stop'))
    store.rollback()
    assert.deepEqual(store.checkpoint(), blank())
    console.log(JSON.stringify({ window, actions, test, guard, restored: true }, null, 2))
  } finally {
    db.close()
    rmSync(root, { recursive: true, force: true })
  }
}
