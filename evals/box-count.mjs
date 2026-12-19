import { boxCost } from '../engine/cost.mjs'
import { writeFileSync } from 'node:fs'
const rows = [6, 7].flatMap((n) => [14, 15].map((c) => boxCost(n, c)))
console.table(rows)
writeFileSync('docs/box-count.json', JSON.stringify(rows, null, 2) + '\n')
