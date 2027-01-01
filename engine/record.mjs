import { measure } from '../web/measurements.js'
import { splitTables } from './classifier.mjs'
import { compileStudy } from './study.mjs'
import { checkedReading, supportsReading } from './observation-claim.mjs'
import { validateHours, correction, hours } from './coverage.mjs'
import { registerData } from './register.mjs'
import { parseInquiry } from './inquiry.mjs'
import { parseSeries, replaces } from './outlook.mjs'
import { plane } from './figure.mjs'
import { verifyConnection } from './connections.mjs'
import { verifyAssembly } from './assembly.mjs'
import { contract } from './predictions.mjs'
import { challenge } from './challenges.mjs'
import { compose } from '../web/story.js'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { methods, prepared, problemFor, seoulEvidence } from '../web/plans.js'
import { observe } from './observe.mjs'
export const hash = (data) => createHash('sha256').update(data).digest('hex')
export function requireThat(ok, msg = 'Invalid record') {
  if (!ok) throw Error(msg)
}
const int = (x, max) => Number.isInteger(x) && x > 0 && x <= max
const str = (s, n) => typeof s === 'string' && s.length <= n
export function directive(d) {
  if (
    d?.plan?.brief &&
    typeof d.question === 'string' &&
    Array.isArray(d.sources) &&
    Object.hasOwn(methods, d.plan.method)
  )
    d = prepared(d)
  const { question: q, plan: p, sources } = d
  requireThat(
    str(q, 2000) && q.trim() && typeof p.method === 'string' && Object.hasOwn(methods, p.method),
    'Enter a question that OpenExplora can check.',
  )
  requireThat(
    int(p.capacity, 12) &&
      int(p.limit, 10) &&
      int(p.max, 7) &&
      int(p.group, 200) &&
      int(p.value, 200) &&
      int(p.seconds, 3600) &&
      ['once', 'idle', 'keep'].includes(p.mode),
    'Check the budget and numeric limits.',
  )
  requireThat(
    Array.isArray(p.weights) && p.weights.length <= 9 && p.weights.every((x) => int(x, p.capacity)),
    'Use up to nine whole weights from 1 to the box capacity.',
  )
  requireThat(Array.isArray(sources) && sources.length <= 10, 'Use up to ten sources.')
  const snapshots = sources.map(({ text, label, locator, kind }) => {
    requireThat(
      str(text, 30000) && str(label, 180) && str(locator, 300) && str(kind, 60),
      'Check the source preview. Limit each extract to 30,000 characters.',
    )
    return { text, label, locator, kind, sha256: hash(text) }
  })
  const { capacity, limit, max, group, value, seconds, mode, method } = p
  const plan = {
    method,
    capacity,
    limit,
    weights: [...p.weights].sort((a, b) => b - a),
    max,
    group,
    value,
    mode,
    seconds,
  }
  if (p.study === 'research/1') {
    requireThat(['research', 'outlook'].includes(method) && p.brief, 'Invalid study method')
    requireThat(
      !snapshots.some((s) =>
        /Generated summary|Prior computation|Model inference|Derived table/i.test(s.kind),
      ),
      'Select original evidence. Derived material cannot support a new study.',
    )
    plan.study = p.study
    if (p.links === 'direct') {
      requireThat(method === 'research' && !p.lesson, 'Conflicting reference policies.')
      plan.links = 'direct'
    }
    if (p.focus) {
      requireThat(str(p.focus, 600), 'Keep the brief under 600 characters.')
      plan.focus = p.focus
    }
    if (p.planner === 'uct') plan.planner = p.planner
  }
  if (p.depth !== undefined) {
    requireThat(
      ['focused', 'deep', 'ongoing'].includes(p.depth) &&
        (p.depth === 'ongoing') === (mode !== 'once'),
      'Choose a valid exploration direction.',
    )
    plan.depth = p.depth
  }
  // Opt in explicitly so records created before these checks still replay.
  if (p.recheck !== undefined) {
    requireThat(
      p.recheck === 'omission/1' &&
        plan.depth === 'deep' &&
        ['procedure', 'matched'].includes(method),
      'Invalid sensitivity plan.',
    )
    plan.recheck = p.recheck
  }
  if (method === 'classifier') {
    requireThat(p.brief && p.max >= 2, 'Review both prediction checks.')
    splitTables(snapshots)
  }
  if (method === 'coverage') {
    requireThat(p.brief === true && p.max >= 4, 'Review all four checks.')
    plan.window = p.window ?? 'all'
    validateHours(snapshots, plan.window)
    if (p.city !== undefined) {
      requireThat(
        equal(p.city, seoulEvidence) &&
          snapshots.every(
            (source, i) =>
              hours(source).study ||
              (i === 0 && source.kind === 'Correction' && hours(source).unit === 'Rentals'),
          ),
        'Use the reviewed city reports and Seoul rental logs.',
      )
      plan.city = seoulEvidence
    }
  }
  if (method === 'register') {
    requireThat(p.brief, 'Review the register first.')
    registerData(snapshots)
  }
  if (method === 'inquiry') {
    requireThat(p.brief === true, 'Missing inquiry brief.')
    parseInquiry(snapshots)
  }
  if (method === 'outlook') {
    requireThat(p.brief === true, 'Review the forecast plan.')
    const parsed = parseSeries(snapshots)
    if (p.feedback !== undefined) {
      requireThat(
        plan.study && parsed.step === 6 && p.feedback === 'feedback/1',
        'Invalid forecast trial',
      )
      plan.feedback = p.feedback
    }
  }
  if (method === 'figure') {
    requireThat(
      p.brief && snapshots.length === 1 && snapshots[0].kind === 'Plot region',
      'Select just one reviewed plot region.',
    )
    plane(snapshots[0].text)
    if (p.policy) {
      const { action, version, prompt, probability, ms, peak, tokens } = p.policy
      requireThat(
        ['A', 'B', 'C'].includes(action) &&
          [version, prompt].every((s) => /^[a-f0-9]{64}$/.test(s)) &&
          [ms, peak, tokens].every((x) => Number.isSafeInteger(x) && x >= 0) &&
          Array.isArray(probability) &&
          probability.length === 3 &&
          probability.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
          Math.abs(probability.reduce((a, b) => a + b) - 1) < 0.001 &&
          'ABC'[probability.indexOf(Math.max(...probability))] === action,
        'Invalid visual proposal',
      )
      plan.policy = { action, version, prompt, probability, ms, peak, tokens }
      if (p.policy.base) {
        const { base, first, helper } = p.policy
        requireThat(
          /^[a-f0-9]{64}$/.test(base) &&
            ['A', 'B', 'C'].includes(first) &&
            [null, 'A', 'B', 'C'].includes(helper),
          'Invalid observation trace',
        )
        Object.assign(plan.policy, { base, first, helper })
      }
    }
  }
  if (method === 'procedure') {
    requireThat(
      p.brief === true &&
        (!Object.hasOwn(p, 'priority') || ['late', 'elapsed'].includes(p.priority)),
      'Review the requested objective.',
    )
    if (p.priority) plan.priority = p.priority
  }
  if (p.brief) {
    plan.brief = true
    const goal = problemFor(q, p, snapshots)
    if (goal.schedule) {
      requireThat(
        int(goal.minimumGain, goal.schedule.minutes * goal.schedule.reads),
        'Choose a positive minimum gain no larger than the number of possible starts.',
      )
      plan.schedule = { minutes: goal.schedule.minutes, reads: goal.schedule.reads }
      plan.gain = goal.minimumGain
    }
    if (
      method === 'handling' ||
      (method === 'discovery' && snapshots[0]?.text.startsWith('Packing 6'))
    ) {
      requireThat(typeof goal.required === 'boolean')
      plan.required = goal.required
    }
  }
  requireThat(method !== 'handling' || plan.brief, 'Review the handling constraint.')
  if (method === 'research') plan.lesson = p.lesson === true
  if (method === 'evidence' && p.search !== undefined) {
    requireThat(
      (p.search === null && !snapshots.length) ||
        (str(p.search, 140) && /^[\p{L}\p{N} ]+$/u.test(p.search) && p.search.trim()),
      'Check the research terms.',
    )
    plan.search = p.search
    if (p.observations !== undefined) {
      requireThat(
        p.observations === 'series/1' &&
          plan.depth === 'deep' &&
          plan.search &&
          snapshots.length &&
          !p.recovery,
        'Invalid measurement plan.',
      )
      plan.observations = p.observations
      measure(plan.search, snapshots)
    }
    if (p.recovery !== undefined) {
      requireThat(
        p.recovery === 'outline/1' && p.search === null && !snapshots.length,
        'Invalid research fallback.',
      )
      plan.recovery = p.recovery
    }
  }
  if (method === 'discovery') {
    const design = contract(snapshots)
    if (design.type === 'packing' && p.follow === true) plan.follow = true
    plan.match = ['off', 'shuffle', 'wide'].includes(p.match) ? p.match : 'full'
    if (p.suggestions) {
      requireThat(
        ['mechanism', 'ordinary', 'artifact'].every((k) => str(p.suggestions[k], 180)),
        'Invalid rival suggestion',
      )
      plan.suggestions = Object.fromEntries(
        ['mechanism', 'ordinary', 'artifact'].map((k) => [k, p.suggestions[k]]),
      )
    }
  }
  const rules = {
    classifier: [
      'First two features may suffice.',
      'Other features may change the predicted class.',
      'Save both predictions for each ID and compare with held-out labels separately.',
    ],
    coverage: plan.city
      ? [
          'A larger network may serve different routines during the week and on weekends.',
          'A larger weekday total could simply reflect the number of weekdays.',
          'Compare shares within each day type, then omit each complete date in turn.',
        ]
      : [
          'All recorded events reflect the direction of change.',
          'Unequal operating time changes the direction.',
          'Match weekday and hour, then omit each weekday in turn.',
        ],
    register: [
      'Compare the means of two recorded periods',
      'Examine whether provisional observations belong in the denominator',
      'Use only the applicable register edition. Preserve both conditional outcomes when unresolved.',
    ],
    inquiry: [
      'Prioritize inspections using only known evidence',
      'Compare spread, cost or keyword order with the learned trial',
      'Score each step on completed reviews only. Leave missing outcomes open.',
    ],
    outlook: [
      'Carry forward the latest observation',
      'Test a learned change and the chance of a strict increase',
      'One step ahead, rolling history of ten. Compare mean absolute error and Brier score with the two baselines.',
    ],
    figure: [
      'Compare the upper edges of two marks',
      'One mark could be absent or nearly tied',
      'Check the first dark row and support count in each half.',
    ],
    procedure: [
      'Test the requested outcome on the submitted observations',
      'Check a simpler alternative and the strongest counterexample',
      'Freeze the bounded program before confirmation and reject a failed check.',
    ],
    handling: [
      'Minimize the number of boxes',
      'A smaller optimality gap may hide higher absolute cost',
      'Compare compliant placements on identical lists and verify exact minima.',
    ],
    discovery: [
      'Compare fixed timing or unrestricted placement',
      'A counting artifact can hide a different pattern',
      'Lock one prediction. Generate new outcomes once, verify by a second method and challenge the boundary.',
    ],
    research: [
      'Compare recorded daily means',
      'Coverage errors can change the denominator',
      'Require a linked register and reconcile zero codes before comparison. Do not infer causation.',
    ],
    transit: [
      'Dips below 99% of normalized brightness',
      'A shared instrumental effect',
      'Require three development dips and one exact 2–15 day interval. Evaluate the reserved third once.',
    ],
    matched: [
      'Pooled group difference',
      'Imbalanced sampling by condition',
      'Compare both groups within every observed condition. No causal inference.',
    ],
    packing: [
      'First available box after descending sort',
      'An alternative partition uses fewer boxes',
      'First failure size, explicit list or size budget, then independent check',
    ],
    table: [
      'Equal sample averages',
      'Group means differ',
      'Report means and check ranges. No causal claim',
    ],
    evidence: plan.observations
      ? [
          'Match the requested fields, periods and populations',
          'A missing period, conflicting source or different comparison could change the result',
          'Recompute the comparison from saved rows. Check provenance against publisher records separately',
        ]
      : plan.recovery
        ? [
            'Define a testable outcome',
            'Identify a competing explanation',
            'Do not infer a factual answer without evidence',
          ]
        : plan.search
          ? [
              'Search terms occur in the retrieved passages',
              'Missing terms, repeated passages or incompatible units limit the comparison',
              'Rank and inspect up to 20 distinct passages without inferring a verdict from term overlap',
            ]
          : [
              'Accounts agree',
              'A denial or incompatible units',
              'Inspect up to 20 distinct passages',
            ],
    retrieval: [
      'All passages',
      'Shorter selection loses an exception',
      'Zero recall loss, no new missed objections and fewer whitespace tokens',
    ],
  }[method]
  return {
    ...(plan.brief ? { problem: problemFor(q, plan, snapshots) } : {}),
    question: q,
    plan,
    sources: snapshots,
    rules,
    evaluator: method + '/1',
  }
}
export function accepted(r) {
  const background = !r.imported && r.visibility === 'local' && r.plan.mode !== 'once'
  return {
    version: 'scope/1',
    question: hash(r.question),
    visibility: r.visibility,
    reader: r.imported ? 'none' : r.model?.policy || 'none',
    operation: r.imported ? 'read-only replay' : r.evaluator,
    plan: hash(JSON.stringify(r.plan)),
    inputs: r.sources.map((s) => s.sha256),
    network: false,
    seconds: r.imported ? 0 : r.plan.seconds,
    mode: r.imported ? 'none' : r.plan.mode,
    results: r.imported ? 0 : background ? 8 : 1,
    stop: 'completion, failure, cancellation or budget',
  }
}
export const pack = (record) => {
  const story = compose(record)
  return {
    format: record.plan.study
      ? 'openexplora/5'
      : record.plan.method === 'procedure'
        ? 'openexplora/4'
        : record.problem
          ? 'openexplora/3'
          : record.assembly || record.lineage
            ? 'openexplora/2'
            : 'openexplora/1',
    record,
    story,
    challenge: challenge(record, story),
    sha256: hash(JSON.stringify(record)),
  }
}
export function verify(pkg) {
  const r = pkg.record
  requireThat(
    pkg.format ===
      (r.plan.study
        ? 'openexplora/5'
        : r.plan.method === 'procedure'
          ? 'openexplora/4'
          : r.problem
            ? 'openexplora/3'
            : r.assembly || r.lineage
              ? 'openexplora/2'
              : 'openexplora/1') && hash(JSON.stringify(r)) === pkg.sha256,
    'Package checksum mismatch',
  )
  const d = directive(r)
  if (r.accepted || r.plan.method === 'coverage')
    requireThat(
      equal(r.accepted, accepted(r)) &&
        ['local', 'public'].includes(r.visibility) &&
        (r.visibility !== 'public' ||
          (!r.imported && r.plan.mode === 'once' && r.plan.seconds <= 60 && r.plan.max <= 6)),
      'Accepted scope differs',
    )
  if (r.model?.reading) {
    const x = r.model.reading
    const answer = x.unknown
      ? { unknown: true }
      : { source: x.source, value: x.value, unit: x.unit }
    requireThat(
      r.model.task === 'intake' &&
        r.model.verdict === 'accepted' &&
        supportsReading(d) &&
        equal(x, checkedReading(d, answer)),
      'Reading differs from the original source',
    )
  }
  requireThat(equal(r.problem, d.problem), 'Decision contract changed')
  for (const k in d) requireThat(equal(d[k], r[k]), 'Source hash or rules changed')
  requireThat(Array.isArray(r.steps) && r.steps.length <= 8 && /^[a-f0-9-]{36}$/.test(r.id))
  if (r.series) {
    const v = r.series
    requireThat(
      (r.assembly || r.lineage) &&
        int(v.number, 8) &&
        v.number > 1 &&
        str(v.reason, 2000) &&
        [v.previous, v.root].every((x) => /^[a-f0-9-]{36}$/.test(x) && x !== r.id) &&
        (v.number === 2) === (v.previous === v.root) &&
        /^[a-f0-9]{64}$/.test(v.previousHash),
      'Invalid revision chain',
    )
  }
  if (r.intake) requireThat(r.assembly && !r.series && !r.imported, 'Unexpected original input')
  let assembly
  if (r.assembly) assembly = verifyAssembly(r)
  if (r.lineage?.version === 'connection/1') assembly = verifyConnection(r)
  else if (r.lineage?.version === 'hours/1') {
    const [x] = r.lineage.inputs
    requireThat(
      r.series &&
        !r.assembly &&
        r.visibility === 'local' &&
        r.plan.method === 'coverage' &&
        r.lineage.inputs.length === 1 &&
        x.access === 'local' &&
        x.position === 0 &&
        /^[a-f0-9]{64}$/.test(x.record) &&
        /^[a-f0-9-]{36}$/.test(x.run) &&
        x.run !== r.series.previous &&
        equal(x.source, r.sources[0]) &&
        correction(r.lineage.previous, x.source),
      'Invalid hourly correction',
    )
    assembly = { verified: true, inputs: 1, version: r.lineage.version }
  } else if (r.lineage?.version === 'series/1') {
    const [x] = r.lineage.inputs
    requireThat(
      r.series &&
        !r.assembly &&
        r.visibility === 'local' &&
        r.plan.study &&
        r.plan.method === 'outlook' &&
        r.lineage.inputs.length === 1 &&
        x.access === 'local' &&
        x.position === 0 &&
        /^[a-f0-9]{64}$/.test(x.record) &&
        /^[a-f0-9-]{36}$/.test(x.run) &&
        x.run !== r.series.previous &&
        equal(x.source, r.sources[0]) &&
        replaces(r.lineage.previous, x.source),
      'Invalid series revision',
    )
    assembly = { verified: true, inputs: 1, version: r.lineage.version }
  } else if (r.lineage?.version === 'procedure-source/1') {
    const refs = r.lineage.inputs
    requireThat(
      r.visibility === 'local' &&
        !r.assembly &&
        r.series &&
        r.plan.method === 'procedure' &&
        r.problem.proposal.goal === 'optimize' &&
        !r.problem.proposal.issue &&
        refs.length === 2 &&
        refs[0].run === r.series.root &&
        refs[1].run !== refs[0].run &&
        r.sources.length === 2 &&
        refs.every(
          (x, i) =>
            x.access === 'local' &&
            int(x.position + 1, 10) &&
            /^[a-f0-9]{64}$/.test(x.record) &&
            /^[a-f0-9-]{36}$/.test(x.run) &&
            equal(x.source, r.sources[i]),
        ),
      'Invalid procedure sources',
    )
    assembly = { verified: true, inputs: 2, version: r.lineage.version }
  } else if (r.lineage) {
    const a = r.lineage
    requireThat(
      !r.assembly &&
        !r.series?.earlierInputs &&
        r.visibility === 'local' &&
        r.plan.method === 'research' &&
        a.version === 'register/1' &&
        a.inputs.length === r.sources.length &&
        a.inputs.every(
          (x, i) =>
            x.access === 'local' &&
            int(x.position + 1, 10) &&
            /^[a-f0-9]{64}$/.test(x.record) &&
            equal(x.source, r.sources[i]) &&
            /^[a-f0-9-]{36}$/.test(x.run),
        ),
      'Invalid register dependencies',
    )
    assembly = { verified: true, inputs: a.inputs.length, version: a.version }
  }
  const prior = []
  for (const s of r.steps) {
    requireThat(!prior.at(-1)?.done)
    const at = s.artifact?.protocol?.at
    if (d.plan.method === 'discovery' && at && prior.length > 1)
      requireThat(at >= prior[1].artifact.protocol.at, 'Local prediction dates out of order')
    const next = observe({ ...d, steps: prior }, undefined, at)
    const { usage, ...body } = s
    if (usage !== undefined)
      requireThat(
        Number.isFinite(usage.ms) &&
          usage.ms >= 0 &&
          Number.isSafeInteger(usage.wallMs) &&
          usage.wallMs >= 0 &&
          usage.wallMs < 86400000,
        'Invalid usage',
      )
    requireThat(equal(next, body), 'Experiment differs at observation ' + next.id)
    prior.push(next)
  }
  requireThat(
    ['complete', 'paused', 'stopped', 'queued', 'failed', 'waiting'].includes(r.status) &&
      Boolean(prior.at(-1)?.done) === (r.status === 'complete'),
    'Incorrect final state',
  )
  if (d.plan.study) {
    requireThat(
      r.visibility === 'local' && equal(r.study, compileStudy(r)),
      'Study or numerical provenance changed',
    )
    requireThat(
      pkg.story !== undefined && pkg.challenge !== undefined,
      'Missing reviewed presentation',
    )
  } else requireThat(!r.study, 'Unexpected research record')
  if (pkg.story !== undefined)
    requireThat(equal(pkg.story, compose(r)), 'Presentation differs from checked evidence')
  if (pkg.challenge !== undefined)
    requireThat(equal(pkg.challenge, challenge(r, compose(r))), 'Sensitivity analysis differs')
  return {
    ...(assembly ? { assembly } : {}),
    verified: prior.length,
    cases: prior.at(-1)?.artifact.count || 0,
  }
}
