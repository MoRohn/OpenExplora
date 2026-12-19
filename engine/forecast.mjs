// A separate worker with no read access to the archive, evaluator or fixtures.
import { forecast } from './predictions.mjs'
import { readFileSync } from 'node:fs'
try {
  const { data } = JSON.parse(readFileSync(0, 'utf8'))
  const start = performance.now()
  const result = forecast(data)
  result.usage = {
    ms: +(performance.now() - start).toFixed(3),
    peakKiB: process.resourceUsage().maxRSS,
  }
  process.stdout.write(JSON.stringify({ result }))
} catch (e) {
  process.stdout.write(JSON.stringify({ error: e.message }))
}
