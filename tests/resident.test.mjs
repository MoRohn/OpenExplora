import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resident } from '../engine/resident.mjs'
import { readingGrammar } from '../engine/context.mjs'
test('missing optional runtime does not create a model process', async () => {
  const worker = resident('./missing-model-binary', 'unused', '.')
  assert.equal(worker.available, false)
  assert.equal(worker.loaded(), false)
  await worker.stop()
})
test(
  'a local reader session reuses weights and releases its idle socket',
  {
    skip:
      process.env.OE_TEST_READER !== '1' ||
      !existsSync('.work/smol.gguf') ||
      !existsSync('.work/llama/llama-server'),
  },
  async (t) => {
    const worker = resident(
      '.work/llama/llama-server',
      '.work/smol.gguf',
      process.cwd() + '/.work',
      500,
    )
    t.after(() => worker.stop())
    for (const reuse of [false, true]) {
      const usage = {}
      const text = await worker.read(
        '<|im_start|>user\n/no_think\nReturn JSON<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n',
        readingGrammar,
        15000,
        usage,
      )
      assert.equal(usage.reused, reuse)
      assert.ok(usage.outputTokens <= 90)
      assert.ok(Array.isArray(JSON.parse(text).refs))
    }
    await new Promise((ok) => setTimeout(ok, 850))
    assert.equal(worker.loaded(), false)
  },
)
