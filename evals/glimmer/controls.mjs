// Exercise the same private process lifecycle as Studio. Synthetic data only.
import { resident } from '../../engine/resident.mjs'
import { spec } from '../../engine/model.mjs'
import { evidenceRequest } from '../../engine/requests.mjs'
import { checkedReading } from '../../engine/observation-claim.mjs'
import { appendFileSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const dir = process.argv[2]
const worker = resident(process.env.OE_MUSE_HOME, spec.revision)
const emit = (x) => appendFileSync(dir + '/controls.jsonl', JSON.stringify(x) + '\n')
const check = { text: 'Return exactly {"ready":true}', limit: 256 }
try {
  await assert.rejects(worker.read(check, 50), /time limit/)
  const boot = {},
    loading = worker.read(check, 60000, boot)
  assert.throws(() => worker.read(check), /busy/)
  const sampler = spawn(
    'python3',
    [
      fileURLToPath(new URL('./footprint.py', import.meta.url)),
      String(worker.pid()),
      dir + '/memory.json',
    ],
    { stdio: 'inherit' },
  )
  assert.ok(JSON.parse((await loading).text).ready)
  emit({ timeout: true, busy: true, boot })
  await assert.rejects(worker.read({ text: ' example'.repeat(18000), limit: 640 }), {
    code: 'context',
  })
  const input = {
    question: 'What mass did the balance record?',
    sources: [
      {
        label: 'Balance',
        text:
          'Inspection complete. Calibration sheet archived.\n'.repeat(75) +
          '2026-07-19 mass = +4.35 kg',
      },
    ],
  }
  const compact = evidenceRequest(input).instruction
  const header = compact.slice(0, compact.indexOf('\n{') + 1)
  const full =
    header +
    JSON.stringify({
      question: input.question,
      records: [
        {
          id: 0,
          label: 'Balance',
          locator: '',
          rows: input.sources[0].text.split('\n').map((line, i) => [i + 1, line]),
          originalLines: 76,
        },
      ],
    })
  for (const arm of ['full', 'compact', 'compact', 'full']) {
    const usage = {}
    const r = await worker.read({ text: arm === 'full' ? full : compact, limit: 640 }, 60000, usage)
    const result = checkedReading(
      input,
      JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, '')),
    )
    emit({
      arm,
      usage,
      checked: result?.line === 76 && result.value === '+4.35' && result.unit === 'kg',
    })
  }
  const start = performance.now()
  while (worker.loaded() && performance.now() - start < 95000) await pause(100)
  assert.ok(!worker.loaded())
  emit({ idleMs: Math.round(performance.now() - start), contextRejected: true })
  await pause(2000)
  assert.equal(sampler.exitCode, 0)
} finally {
  await worker.stop()
}
