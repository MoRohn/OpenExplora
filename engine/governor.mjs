import { choose } from './uct.mjs'
import { createHash } from 'node:crypto'
export const seal = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function reserve(ms, dynamic = false, pending = 1, render = 100) {
  return Math.min(
    ms,
    Math.max(500, dynamic ? Math.ceil(pending * 125 + render * 2) : Math.ceil(ms * 0.15)),
  )
}
export function allowance(d, remaining = Infinity, mode = 'fixed') {
  const ms = Math.max(0, Math.min(remaining, d.plan.seconds * 1000))
  const final = reserve(ms, mode === 'dynamic', d.plan.method === 'research' ? 5 : 2)
  return {
    ms,
    final,
    reviewMs: Math.min(60000, Math.max(0, ms - final)),
    calls: 2,
    searches: 6,
    positions: 16384,
    completion: 640,
    steps: 8,
  }
}
export function selectAction(state, actions, options = {}) {
  const eligible = actions.filter(
    (a) =>
      a.allowed !== false &&
      !state.done.includes(a.id) &&
      a.cost <= state.left &&
      (!a.via?.length || a.via.some((v) => state.keys.includes(v))),
  )
  const score = (a) =>
    a.impact * 4 +
    a.distinguish * 2 +
    a.independence -
    Math.ceil(a.cost / 200) +
    (options.bonus?.[a.kind] || 0)
  const ranked = eligible
    .map((x) => ({ ...x, rank: score(x) }))
    .sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id))
  const strategy = options.strategy || 'greedy'
  const branch = ranked.length > 1 && actions.some((a) => a.via?.length)
  const tree =
    branch && strategy !== 'greedy'
      ? choose(
          actions
            .filter((a) => a.cost <= state.left && !state.done.includes(a.id))
            .map((a) => ({
              ...a,
              rank: score(a),
              via: a.via?.some((v) => state.keys.includes(v)) ? [] : a.via,
            })),
          {
            strategy,
            seed: state.seed,
            iterations: 32,
            depth: 4,
            capacity: Math.min(state.steps, 6),
          },
        )
      : null
  const best = ranked.find((a) => a.id === tree?.action) || ranked[0]
  return {
    state: seal(state),
    seed: state.seed,
    selected: best?.id || null,
    reason: best
      ? tree?.reason || 'Largest decision impact after independence and cost'
      : 'No feasible discriminating observation',
    ranked: ranked.map(({ id, rank }) => ({ id, rank })),
    tree,
  }
}
// Scores describe the work to attempt. Only observations from the referenced
// originals can satisfy an obligation.
export function planChecks(d, t, options = {}) {
  const requirements = t.needs || []
  const candidates = requirements.map((x) => {
    const objection = x.role === 'coverage'
    const via =
      x.role === 'coverage' && t.crosswalk
        ? ['link']
        : x.role === 'measurements'
          ? ['register']
          : []
    return {
      id: x.id,
      source: x.source,
      kind: objection ? 'counter' : via.length ? 'follow' : 'query',
      impact: x.required ? 3 : 1,
      distinguish: objection ? 3 : 2,
      independence: requirements
        .slice(0, requirements.indexOf(x))
        .some((y) => d.sources[y.source].text === d.sources[x.source].text)
        ? 0
        : 1,
      cost: Math.ceil(d.sources[x.source].text.length / 100) + 1,
      via,
      unlock: x.role === 'crosswalk' ? ['link'] : [x.role],
      cover: [objection ? 'correction' : x.role],
      objection,
    }
  })
  const state = {
    objective: d.question,
    revisions: d.sources.map((x) => x.sha256 || seal(x.text)),
    pending: requirements.map((x) => x.id),
    survivors: ['coverage', 'shift', 'report'],
    done: [],
    keys: [],
    left: allowance(d).ms - allowance(d).final,
    steps: 10,
    seed: options.seed || 17,
  }
  const log = []
  while (state.steps > 0 && state.pending.length) {
    const decision = selectAction(state, candidates, options)
    if (!decision.selected) break
    const action = candidates.find((a) => a.id === decision.selected)
    const source = d.sources[action.source]
    const verified =
      !!source?.text.trim() &&
      (!source.sha256 || createHash('sha256').update(source.text).digest('hex') === source.sha256)
    log.push({
      ...decision,
      parent: log.at(-1)?.selected || null,
      revision: state.revisions[action.source],
      permission: 'read-original',
      remaining: state.left,
      cancelled: false,
      source: action.source,
      expected: action.cover,
      observed: verified ? 'original located' : 'unavailable',
      cost: action.cost,
    })
    state.pending = state.pending.filter((k) => k !== action.id)
    state.done.push(action.id)
    state.steps--
    state.left -= action.cost
    if (verified) state.keys.push(...action.unlock)
    if (!verified) break
  }
  return { log, pending: state.pending, order: log.map((x) => x.source) }
}
