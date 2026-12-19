import { readFileSync, statSync } from 'node:fs'
import { worker } from '../engine/queue.mjs'
import { resolve } from 'node:path'
const inputs = process.argv.slice(2).map((x) => resolve(x))
process.chdir(resolve(import.meta.dirname, '..'))
for (const path of inputs.length ? inputs : ['examples/public.json', 'examples/replay.json']) {
  if (statSync(path).size > 5000000) throw Error('Package too large')
  const result = await worker('verify', JSON.parse(readFileSync(path, 'utf8')))
  console.log(path, result)
}
