// Run inside the isolated worker via stdin on the production host before DNS.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import http from 'node:http'
const url = new URL(process.env.OE_ORIGIN)
const get = (path, method = 'GET', headers = {}) =>
  new Promise((ok, no) => {
    const req = http.request(
      { host: '127.0.0.1', port: 4332, path, method, headers: { host: url.host, ...headers } },
      (r) => {
        const chunks = []
        const h = createHash('sha256')
        let length = 0
        r.on('data', (c) => {
          length += c.length
          h.update(c)
          if (length <= 1048576) chunks.push(c)
        })
        r.on('error', no)
        r.on('end', () =>
          ok({
            status: r.statusCode,
            headers: r.headers,
            body: Buffer.concat(chunks),
            length,
            digest: h.digest('hex'),
          }),
        )
      },
    )
    req.setTimeout(30000, () => req.destroy(Error('Stalled request')))
    req.on('error', no)
    req.end()
  })
const health = JSON.parse((await get('/healthz')).body)
const info = JSON.parse((await get('/api/info')).body)
assert.equal(health.status, 'ready')
assert.equal(info.revision, process.env.EXPECTED_REVISION)
assert.equal(health.revision, info.revision)
assert.equal(info.demo, true)
assert.equal(info.retention, 'inactive-90d')
assert.equal(info.archiveSchema, 3)
assert.equal(info.inactivityDays, 90)
assert.deepEqual(
  info.editions.map((e) => e.title),
  ['Standard', 'Lite'],
)
for (const e of info.editions) {
  assert.equal(e.release, true)
  assert.equal(e.sha256, process.env['OE_' + e.title.toUpperCase() + '_SHA256'])
  const head = await get(e.path, 'HEAD')
  assert.equal(head.status, 200)
  assert.equal(Number(head.headers['content-length']), e.bytes)
  assert.equal(head.headers.etag, '"' + e.sha256 + '"')
  const last = await get(e.path, 'GET', { range: 'bytes=-512' })
  assert.equal(last.status, 206)
  assert.equal(last.length, 512)
  const full = await get(e.path)
  assert.equal(full.length, e.bytes)
  assert.equal(full.digest, e.sha256)
  console.log(e.title, e.bytes, full.digest, 'full payload verified')
}
console.log(info.revision, 'ready')
