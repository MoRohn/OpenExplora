// Run via launch.sh in an internal Docker network with test-only DNS and trust.
import { createHash } from 'node:crypto'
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
const html = await (await request('/')).text()
assert.ok(html.includes('/assets/' + revision + '/app.js'))
const js = await request('/assets/' + revision + '/app.js')
assert.ok(js.headers.get('cache-control').includes('immutable'))
assert.equal(await js.text(), await (await request('/app.js')).text())
await request('/assets/' + '0'.repeat(64) + '/app.js', 404)
if (!process.env.OE_MAC_EDITIONS) assert.deepEqual(editions, [])
else {
  assert.deepEqual(
    editions.map((e) => e.title),
    ['Standard', 'Lite'],
  )
  for (const { title, path, sha256, bytes, release } of editions) {
    const file = 'OpenExplora-' + title + '-arm64.zip'
    assert.equal(release, true)
    assert.equal(path, '/downloads/' + sha256 + '/' + file)
    assert.ok(bytes > 100 && bytes < 1000000, 'Expected a small synthetic archive')
    const url = origin + path
    const tag = '"' + sha256 + '"'
    const head = await fetch(url, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('etag'), tag)
    assert.equal(head.headers.get('content-length'), String(bytes))
    assert.equal(head.headers.get('accept-ranges'), 'bytes')
    assert.equal(head.headers.get('content-disposition'), 'attachment; filename="' + file + '"')
    const part = async (range, status, ifRange = tag) => {
      const res = await fetch(url, { headers: { range, 'If-Range': ifRange } })
      assert.equal(res.status, status)
      return Buffer.from(await res.arrayBuffer())
    }
    const first = await part('bytes=0-49', 206)
    const last = await part('bytes=50-', 206)
    assert.equal(first.length, 50)
    assert.equal(last.length, bytes - 50)
    const combined = Buffer.concat([first, last])
    assert.equal(createHash('sha256').update(combined).digest('hex'), sha256)
    assert.deepEqual(await part('bytes=-9', 206), last.subarray(-9))
    assert.deepEqual(await part('bytes=50-', 200, '"old"'), combined)
    await part('bytes=' + bytes + '-', 416)
    await part('bytes=-0', 416)
    await request('/' + file, 404)
    await request(path + '.sha256', 404)
  }
}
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
  retention: 'inactive-90d', consent: true,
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
