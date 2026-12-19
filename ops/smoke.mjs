// External read-only verification, pinned to the expected pair. Never publish a visitor record.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { probe } from './monitor.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const m = JSON.parse(readFileSync(process.argv[2]))
const origin = 'https://openexplora.com'
const cfg = {
  origin,
  current: m.revision,
  asset: m.assets['web/app.js'],
  macs: ['Standard', 'Lite'].map((k) => m.mac.editions[k].sha256).join(','),
}
const get = (url, options = {}) =>
  fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    ...options,
  })
for (const delay of [0, 60000]) {
  await wait(delay)
  assert.deepEqual(await probe(cfg), [])
  const state = await (await get(origin + '/readyz')).json()
  assert.equal(state.state, 'healthy')
  assert.equal(state.canaryFailures, 0)
  const www = await get('https://www.openexplora.com/covenant/?probe=1')
  assert.equal(www.status, 308)
  assert.equal(www.headers.get('location'), origin + '/covenant/?probe=1')
  assert.match(await (await get(origin + '/covenant/')).text(), /Covenant/i)
  for (const title of ['Standard', 'Lite']) {
    const { sha256, bytes } = m.mac.editions[title]
    const path = '/downloads/' + sha256 + '/OpenExplora-' + title + '-arm64.zip'
    const head = await get(origin + path, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(Number(head.headers.get('content-length')), bytes)
    assert.equal(head.headers.get('etag'), '"' + sha256 + '"')
    const tail = await get(origin + path, { headers: { Range: 'bytes=-512' } })
    assert.equal(tail.status, 206)
    assert.equal(
      tail.headers.get('content-range'),
      'bytes ' + (bytes - 512) + '-' + (bytes - 1) + '/' + bytes,
    )
    assert.equal((await tail.bytes()).length, 512)
  }
  console.log(JSON.stringify({ checked: new Date(), commit: m.commit, ...state, pair: true }))
}
