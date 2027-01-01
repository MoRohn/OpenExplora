import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { revised } from '../web/research-fixtures.js'
import { samples, infer } from '../web/plans.js'
import { verify } from '../engine/record.mjs'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'openexplora-'))
const servers = []
async function start(demo) {
  const port = 50000 + Math.floor(Math.random() * 10000)
  const child = spawn(process.execPath, ['server.mjs', ...(demo ? ['--public'] : [])], {
    env: { ...process.env, OE_DATA: dir, PORT: port },
  })
  child.stderr.pipe(process.stderr)
  servers.push(child)
  await once(child.stdout, 'data')
  const origin = 'http://127.0.0.1:' + port
  let cookie = ''
  return async (path, body, other = false) => {
    const res = await fetch(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { Origin: origin, 'X-OpenExplora': '1', Cookie: other ? '' : cookie },
    })
    if (!other) cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie
    const result = await res.json()
    if (!res.ok) throw Error(result.error)
    return result
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
try {
  const remote = await start(true),
    local = await start(false)
  const d = { ...samples[0], plan: infer(samples[0].question, []), retention: 'inactive-90d', consent: true }
  await assert.rejects(remote('run', { ...d, consent: false }))
  await assert.rejects(remote('run', { ...d, question: 'user@example.org' }))
  const now = performance.now()
  const { id } = await remote('run', d)
  let pkg
  for (let i = 0; i < 500; i++) {
    pkg = (await remote('runs/' + id)).pkg
    if (pkg.record.status === 'complete') break
    await sleep(10)
  }
  console.log(
    'Public HTTP acceptance through complete response, ms',
    Math.round(performance.now() - now),
  )
  assert.equal(verify(pkg).cases, 8007)
  assert.equal((await remote('verify', { id })).cases, 8007)
  assert.equal((await remote('runs/' + id, null, true)).canEdit, false)
  await assert.rejects(remote('run', d))
  assert.equal((await remote('runs')).length, 1)
  assert.equal((await local('runs')).length, 0)
  const imported = await local('import', pkg)
  const snapshot = (await local('runs/' + imported.id)).pkg
  assert.equal(snapshot.record.parent, id)
  assert.equal((await local('verify', imported)).cases, 8007)
  assert.deepEqual(snapshot.record.steps, pkg.record.steps)
  await assert.rejects(local('import', { ...pkg, sha256: 'edited' }))
  const deep = { ...revised, plan: infer(revised.question, revised.sources), retention: 'inactive-90d', consent: true }
  await assert.rejects(remote('related', { query: 'M17' }))
  await assert.rejects(remote('lesson', { id, action: 'promote' }))
  await assert.rejects(remote('catalog', { query: 'test' }))
  await assert.rejects(remote('recipe', { action: 'recall', role: 'packing' }))
  const published = await remote('run', deep, true)
  let result
  for (let i = 0; i < 300; i++) {
    result = (await remote('runs/' + published.id)).pkg
    if (result.record.status === 'complete') break
    await sleep(15)
  }
  verify(result)
  assert.equal(result.story.analysis.current.percent, -4)
  assert.equal(result.record.visibility, 'public')
  assert.equal((await local('related', { query: 'M17' })).length, 0)
  const continued = await local('import', result)
  assert.equal((await local('runs/' + continued.id)).pkg.record.visibility, 'local')
  // An imported package is replayable, but cannot supply original local evidence.
  assert.equal((await local('verify', continued)).verified, verify(result).verified)
  assert.deepEqual(await local('related', { query: 'M17' }), [])
  const original = await local('run', deep)
  for (let i = 0; i < 300; i++) {
    if ((await local('runs/' + original.id)).pkg.record.status === 'complete') break
    await sleep(15)
  }
  const hits = await local('related', { query: 'M17' })
  assert.ok(hits.some((hit) => hit.run === original.id && hit.source.label === 'log'))
  assert.ok(hits.every((hit) => hit.occurrences.every((item) => item.run === original.id)))
  assert.ok((await local('lesson', { id: continued.id, action: 'promote' })).enabled)
  assert.equal((await remote('info')).policy, null)
  assert.equal((await local('lesson', { id: continued.id, action: 'rollback' })).enabled, false)
  await assert.rejects(local('run', { ...deep, plan: { ...deep.plan, lesson: true } }))
  console.log('Deep research publication, continuation and policy isolation passed.')
  writeFileSync('examples/public.json', JSON.stringify(pkg, null, 2) + '\n')
  writeFileSync('examples/replay.json', JSON.stringify(snapshot, null, 2) + '\n')
  console.log('Public / local isolation, import and independent HTTP verification passed.')
} finally {
  for (const child of servers) {
    child.kill()
    await once(child, 'exit')
  }
  rmSync(dir, { recursive: true, force: true })
}
