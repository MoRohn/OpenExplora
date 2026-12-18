import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, kernel } from '../engine/kernel.mjs'
import { search } from '../engine/packing.mjs'
import { checkLevel } from '../engine/check.mjs'
test(
  'native search and evaluation agree with both independent implementations',
  { skip: !kernel },
  async () => {
    for (const capacity of [2, 5, 8, 9, 10, 11, 12])
      for (const limit of [2, 3, 10])
        for (const size of [1, 4, 6]) {
          const plan = { capacity, limit, weights: [] },
            expected = search(plan, size)
          checkLevel(plan, expected)
          for (const mode of [0, 1]) assert.deepEqual(await evaluate(plan, size, mode), expected)
        }
    for (const weights of [
      [8, 7, 4, 4, 3, 3, 3, 3, 1],
      [6, 5, 3, 2, 2, 2],
      [1, 1, 1, 1],
    ]) {
      const p = { capacity: 10, limit: 10, weights }
      for (const mode of [0, 1])
        assert.deepEqual(await evaluate(p, weights.length, mode), search(p, weights.length))
    }
  },
)
