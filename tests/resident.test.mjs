import test from 'node:test'
import assert from 'node:assert/strict'
import { resident } from '../engine/resident.mjs'
import { spec } from '../engine/model.mjs'
test('a missing Muse installation cannot send a prompt elsewhere', async () => {
  const worker = resident('./missing-environment', spec.revision)
  assert.equal(worker.available, false)
  await assert.rejects(worker.read({ text: 'inert', limit: 30 }, 2000), /installation/)
  assert.equal(worker.loaded(), false)
  await worker.stop()
})
test(
  'the private Glimmer process reuses weights and exits when idle',
  { skip: process.env.OE_TEST_READER !== '1' },
  async (t) => {
    const worker = resident(
      process.env.OE_MUSE_HOME ||
        process.env.HOME + '/Library/Application Support/OpenExplora/muse',
      spec.revision,
      500,
    )
    t.after(() => worker.stop())
    for (const reused of [false, true]) {
      const usage = {}
      const reply = await worker.read(
        { text: 'Return only the JSON object {"ok":true}.', limit: 256 },
        90000,
        usage,
      )
      assert.equal(usage.reused, reused)
      assert.ok(usage.outputTokens <= 256)
      assert.equal(JSON.parse(reply.text).ok, true)
    }
    await new Promise((ok) => setTimeout(ok, 850))
    assert.equal(worker.loaded(), false)
  },
)
