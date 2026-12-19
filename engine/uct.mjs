// Edges describe real, authorized inspection opportunities. A rollout never invokes a tool.
export function upper(parent, edge, c = Math.SQRT2) {
  return edge.visits
    ? edge.sum / edge.visits + c * Math.sqrt(Math.log(Math.max(1, parent)) / edge.visits)
    : Infinity
}
export function choose(
  actions,
  {
    seed = 17,
    depth = 6,
    iterations = 64,
    capacity = 10,
    initial = [],
    strategy = 'uct',
    deadline = Infinity,
    c = Math.SQRT2,
  } = {},
) {
  capacity = Math.max(0, Math.min(capacity, 10))
  depth = Math.min(depth, 6)
  if (actions.length > 240) throw Error('Inspection budget exceeded')
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const usable = actions.filter((a) => a.allowed !== false)
  const state = (history) => ({
    seen: new Set(history.map((a) => a.id)),
    families: new Set(history.map((a) => a.family || a.id)),
    keys: new Set(history.flatMap((a) => a.unlock || [])),
    covered: new Set(history.flatMap((a) => a.cover || [])),
  })
  function next(path) {
    const s = state(path)
    if (path.length >= capacity) return []
    const eligible = usable.filter(
      (a) =>
        !s.seen.has(a.id) &&
        !s.families.has(a.family || a.id) &&
        (!a.via?.length || a.via.some((k) => s.keys.has(k))),
    )
    const ordered = eligible.sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id))
    const objection = ordered.find((a) => a.objection)
    if (objection) {
      ordered.splice(ordered.indexOf(objection), 1)
      ordered.unshift(objection)
    }
    const families = new Set()
    return ordered.filter((a) => !families.has(a.family || a.id) && families.add(a.family || a.id))
  }
  function reward(path) {
    const s = state(path)
    return Math.max(
      -1,
      Math.min(
        1,
        s.covered.size / 7 +
          (s.covered.has('correction') ? 0.12 : 0) -
          path.reduce((v, a) => v + 0.012 + Math.min(0.08, (a.cost || 0) / 100000), 0),
      ),
    )
  }
  const node = (path) => ({ path, edges: [], options: next(path), visits: 0, sum: 0 })
  const root = node(initial)
  let expansions = 0,
    rollouts = 0
  const top = (edges) =>
    edges
      .slice()
      .sort((a, b) => b.visits - a.visits || b.sum - a.sum || a.id.localeCompare(b.id))[0]
  const finish = (action, reason) => ({
    action: action?.id || null,
    reason,
    expansions,
    rollouts,
    visits: root.visits,
    alternatives: root.edges.map((e) => ({
      id: e.id,
      visits: e.visits,
      mean: e.visits ? e.sum / e.visits : 0,
    })),
  })
  if (performance.now() >= deadline || !root.options.length || depth <= 0)
    return finish(null, 'No feasible inspection')
  if (root.options.length === 1 || strategy === 'greedy')
    return finish(root.options[0], 'Direct inspection')
  if (strategy === 'random')
    return finish(root.options[Math.floor(random() * root.options.length)], 'Seeded random')
  if (strategy === 'beam' || strategy === 'exact') {
    let beam = [initial],
      best = initial
    for (let i = 0; i < depth && beam.length && performance.now() < deadline; i++) {
      const candidates = []
      for (const path of beam)
        for (const a of next(path)) {
          const child = [...path, a]
          expansions++
          if (reward(child) > reward(best)) best = child
          candidates.push(child)
          if (expansions >= 4096 || performance.now() >= deadline)
            return finish(best[initial.length], 'Expansion ceiling')
        }
      beam = candidates
        .sort((a, b) => reward(b) - reward(a))
        .slice(0, strategy === 'beam' ? 3 : 4096)
    }
    return finish(best[initial.length], strategy)
  }
  for (let i = 0; i < Math.min(iterations, 96) && performance.now() < deadline; i++) {
    let n = root
    const path = [n]
    while (n.options.length && path.length <= depth) {
      const width = Math.min(n.options.length, Math.max(2, Math.ceil(2 * Math.sqrt(n.visits + 1))))
      if (n.edges.length < width) {
        const a = n.options[n.edges.length],
          child = { ...node([...n.path, a]), id: a.id }
        n.edges.push(child)
        path.push(child)
        expansions++
        n = child
        break
      }
      n = n.edges.reduce((a, b) => (upper(n.visits, b, c) > upper(n.visits, a, c) ? b : a))
      path.push(n)
    }
    const sim = n.path.slice()
    while (sim.length - initial.length < depth) {
      const options = next(sim)
      if (!options.length) break
      sim.push(options[Math.floor(random() * options.length)])
    }
    const value = reward(sim)
    for (const edge of path) {
      edge.visits++
      edge.sum += value
    }
    rollouts++
  }
  return finish(
    top(root.edges),
    rollouts ? 'Most visited feasible edge' : 'Search budget exhausted',
  )
}
