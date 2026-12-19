// Run via launch.sh in an internal Docker network with test-only DNS and trust.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { routePlan } from './web/guide.js'
import { studySource, studyQuestion } from './web/field-desk.js'
import { seoulEvidence } from './web/plans.js'
import { verify } from './engine/record.mjs'

const origin = process.env.OE_ORIGIN
assert.equal(origin, 'https://openexplora.com')
async function request(path, status = 200, body, cookie = '', source = origin) {
  const r = await fetch(new URL(path, origin), {
    redirect: 'manual',
    method: body ? 'POST' : 'GET',
    headers: { origin: source, cookie, 'X-OpenExplora': '1' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  assert.equal(r.status, status, path + ' returned ' + r.status)
  return r
}
const redirect = await request('https://www.openexplora.com/covenant/?test=1', 308)
assert.equal(redirect.headers.get('location'), origin + '/covenant/?test=1')
for (const path of ['/', '/covenant/', '/field-desk.js']) {
  const page = await request(path)
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.ok((await page.text()).length > 100)
}
assert.equal((await (await request('/healthz')).json()).status, 'ready')
const info = await request('/api/info')
const { demo, editions, revision } = await info.json()
assert.equal(demo, true)
assert.deepEqual(editions, [])
const session = info.headers.get('set-cookie')
for (const token of ['HttpOnly', 'SameSite=Strict', 'Secure'])
  assert.ok(session.split('; ').includes(token))
const cookie = session.split(';')[0]
const sources = [studySource('2018-04')]
const job = {
  question: studyQuestion,
  sources,
  plan: { ...routePlan(studyQuestion, sources), city: seoulEvidence, window: 'all' },
  ticket: crypto.randomUUID(),
  consent: true,
}
await request('/api/run', 400, job, cookie, 'https://other.invalid')
await request('/api/run', 413, 'X'.repeat(262143), cookie)
const submit = async () => (await (await request('/api/run', 200, job, cookie)).json()).id
const id = await submit()
assert.ok(id)
assert.equal(await submit(), id)
const started = Date.now()
for (;;) {
  const { pkg, canEdit } = await (await request('/api/runs/' + id)).json()
  assert.equal(canEdit, false)
  if (pkg.record.status === 'complete') {
    assert.equal(verify(pkg).verified, 4)
    break
  }
  assert.ok(Date.now() - started < 60000)
  await sleep(150)
}
await request('/api/withdraw', 400, { id })
await request('/api/withdraw', 200, { id }, cookie)
assert.deepEqual(await (await request('/api/runs')).json(), [])
console.log(
  JSON.stringify(
    {
      tested: new Date(),
      revision,
      https: 'local CA',
      redirect: 308,
      bodyLimit: 413,
      verified: 4,
      withdrawn: true,
      editions,
      pass: true,
    },
    null,
    2,
  ),
)
