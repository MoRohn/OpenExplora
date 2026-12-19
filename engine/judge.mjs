// Independent exact check. A prefix with the same subset, last category,
// switch count and violation count has identical possible futures.
const assert = (ok) => {
  if (!ok) throw Error('Independent check disagrees')
}
export function reference(rows, cost, p) {
  const n = rows.length
  const size = 1 << n
  const sums = Array(size).fill(0)
  const best = new Map()
  const choose = (key, late, elapsed) => {
    const v = p.primary === 'late' ? [late, elapsed] : [elapsed, late]
    const prev = best.get(key)
    if (!prev || prev[0] > v[0] || (prev[0] === v[0] && prev[1] > v[1])) best.set(key, v)
  }
  const sets = Array.from({ length: size }, () => new Map())
  sets[0].set('start', { last: null, k: 0, late: 0 })
  for (let mask = 0; mask < size; mask++) {
    const selected = rows.filter((_, i) => mask & (1 << i))
    sums[mask] = selected.reduce((s, x) => s + x.duration, 0)
    const used = new Set(selected.map((r) => r.group))
    for (const state of sets[mask].values()) {
      if (mask === size - 1) {
        const elapsed = sums[mask] + cost * state.k
        choose('all', state.late, elapsed)
        if (state.k === used.size - 1) choose('groups', state.late, elapsed)
      }
      rows.forEach((row, j) => {
        if (mask & (1 << j)) return
        const k = state.k + Number(mask !== 0 && row.group !== state.last)
        const slack = row.due - sums[mask] - row.duration - cost * k
        const late = state.late + Number(slack < 0 || (p.strict && slack === 0))
        const next = sets[mask | (1 << j)]
        const key = JSON.stringify([row.group, k])
        if (!next.has(key) || next.get(key).late > late) next.set(key, { last: row.group, k, late })
      })
    }
  }
  return best
}
export function judge(rows, cost, p, options) {
  const ranks = reference(rows, cost, p)
  for (const [i, opt] of options.entries()) {
    assert(
      opt.timeline.length === rows.length &&
        new Set(opt.timeline.map((x) => x.key)).size === rows.length,
    )
    let elapsed = 0,
      late = 0
    const groups = []
    for (const [j, entry] of opt.timeline.entries()) {
      const row = rows.find((r) => r.key === entry.key)
      assert(row && (!i ? row === rows[j] : true))
      if (groups.at(-1) !== row.group) {
        if (j) elapsed += cost
        groups.push(row.group)
      }
      elapsed += row.duration
      const missed = p.strict ? elapsed >= row.due : elapsed > row.due
      assert(entry.finish === elapsed && entry.late === missed && entry.due === row.due)
      late += +missed
    }
    assert(late === opt.late && elapsed === opt.elapsed)
    if (i === 1) assert(groups.length === new Set(groups).size)
    if (i) {
      const rank = ranks.get(i === 1 ? 'groups' : 'all')
      assert(
        rank[0] === (p.primary === 'late' ? late : elapsed) &&
          rank[1] === (p.primary === 'late' ? elapsed : late),
      )
    }
  }
}
// Stack machine checker, independent of the recursive generator.
export function evaluate(expr, row) {
  const stack = []
  function emit(tree) {
    if (typeof tree === 'number') {
      stack.push(row[tree])
      return
    }
    const [op, l, r] = tree
    emit(l)
    emit(r)
    const y = stack.pop(),
      x = stack.pop()
    switch (op) {
      case '+':
        stack.push(x + y)
        break
      case '-':
        stack.push(x - y)
        break
      case '*':
        stack.push(x * y)
        break
      case '/':
        stack.push(x / y)
        break
      case 'min':
        stack.push(Math.min(x, y))
        break
      case 'max':
        stack.push(Math.max(x, y))
        break
      default:
        throw Error('Unknown operator')
    }
  }
  emit(expr)
  assert(stack.length === 1)
  return stack[0]
}
export function jackknife(pairs, observed) {
  const out = pairs.map((_, i) => pairs.filter((_, k) => i !== k))
  const stats = out.map(
    (rows) =>
      (rows.reduce((s, x) => s + x[1], 0) - rows.reduce((s, x) => s + x[0], 0)) / rows.length,
  )
  assert(stats.every((d, i) => Math.abs(d - observed[i]) < 1e-7))
}
