// Launch the packaged or source service with only a synthetic research record.
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { initial } from '../web/research-fixtures.js'
import { infer } from '../web/plans.js'
import { verify } from '../engine/record.mjs'
const dir = mkdtempSync(tmpdir() + '/oe-review-')
const port = 48000 + Math.floor(Math.random() * 1000)
const url = 'http://127.0.0.1:' + port
const s = spawn(process.execPath, ['server.mjs'], {
  cwd: process.env.APP_RESOURCES,
  env: {
    ...process.env,
    PORT: String(port),
    OE_MUSE_HOME:
      process.env.OE_MUSE_HOME ||
      process.env.HOME + '/Library/Application Support/OpenExplora/muse',
    OE_DATA: dir,
  },
})
s.stderr.pipe(process.stderr)
try {
  await once(s.stdout, 'data')
  const call = async (path, body) => {
    const r = await fetch(
      url + '/api/' + path,
      body
        ? {
            method: 'POST',
            headers: { Origin: url, 'X-OpenExplora': '1' },
            body: JSON.stringify(body),
          }
        : {},
    )
    const a = await r.json()
    if (!r.ok) throw Error(a.error)
    return a
  }
  await call('learning', { action: 'enable' })
  await call('learning', { action: 'measure' })
  const x = initial
  const { id } = await call('run', {
    ...x,
    plan: { ...infer(x.question, x.sources), brief: true },
    glimmer: true,
  })
  for (let i = 0; i < 100; i++) {
    const { pkg } = await call('runs/' + id)
    if (pkg.record.status !== 'complete') {
      await new Promise((r) => setTimeout(r, 100))
      continue
    }
    verify(pkg)
    const m = pkg.record.model
    console.log(
      JSON.stringify({
        ms: m.ms,
        attempts: m.attempts?.map((a) => a.valid),
        role: m.support?.role,
        helper: m.support?.helper,
        reward: (await call('info')).learning.review,
      }),
    )
    assert.equal(m.support.role, 'measurement')
    assert.ok(m.support.helper)
    assert.equal(m.spec.name, 'Muse Glimmer 1.5 30B')
    break
  }
  assert.equal((await call('info')).learning.review.arms[0].n, 1)
} finally {
  if (s.exitCode === null) {
    s.kill()
    await once(s, 'exit')
  }
  rmSync(dir, { recursive: true, force: true })
}
