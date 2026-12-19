// Never reinterpret a continuous loss as a count of successful checks.
const count = (n) => Number.isSafeInteger(n) && n >= 0
const loss = (x) => Number.isFinite(x) && x >= 0 && x <= 1
const labels = ['Scaled value loss', 'Brier score for a rise']
export function learningScores(result) {
  const unavailable = 'Scores unavailable for this saved trial.'
  const section = (n, prior, next, kept, title) => {
    if (
      !count(n) ||
      !n ||
      ![0, 1].every((j) => loss(prior?.[j]) && loss(next?.[j]) && typeof kept?.[j] === 'boolean')
    )
      return unavailable
    return (
      title +
      ' · ' +
      n +
      ' held-out forecast' +
      (n === 1 ? '' : 's') +
      '. Lower is better. ' +
      labels
        .map(
          (label, j) =>
            label +
            ' ' +
            prior[j].toFixed(4) +
            ' → ' +
            next[j].toFixed(4) +
            ' (' +
            (kept[j] ? 'retained for replay' : 'earlier rule kept') +
            ').',
        )
        .join(' ')
    )
  }
  const pair = (x) => [x?.level, x?.direction]
  const main = section(
    result.probes,
    pair(result.before),
    pair(result.after),
    pair(result.accepted),
    'Distinct ten-reading windows',
  )
  const f = result.feedback
  return (
    main +
    (f ? ' ' + section(f.probes, f.prior, f.candidate, f.accepted, 'Latest six-hour series') : '')
  )
}
export function assemblyReceipt(v) {
  if (!v?.verified || !count(v.inputs) || !v.inputs || (v.rows != null && !count(v.rows)))
    return 'Verification counts unavailable.'
  return (
    (v.rows != null
      ? 'Rebuilt ' + v.rows + ' row' + (v.rows === 1 ? '' : 's') + ' from '
      : 'Verified evidence from ') +
    v.inputs +
    ' source edition' +
    (v.inputs === 1 ? '' : 's') +
    '.' +
    (v.live === null ? ' Embedded evidence only.' : ' Archive references verified.')
  )
}
export function caseUnit(r, n) {
  const unit =
    r.plan.method === 'discovery' && r.steps[0]?.artifact.design?.type === 'timing'
      ? 'schedule'
      : {
          outlook: 'forecast',
          coverage: 'hour pair',
          packing: 'list',
          handling: 'list',
          discovery: 'list',
          classifier: 'sample',
        }[r.plan.method] || 'case'
  return unit + (n === 1 ? '' : 's')
}
export function verificationReceipt(r, v) {
  const a = r.steps.at(-1)?.artifact
  if (
    !count(v?.verified) ||
    v.verified !== r.steps.length ||
    !count(v.cases) ||
    v.cases !== (a?.count ?? 0)
  )
    return 'Verification counts unavailable.'
  return (
    'Verified ' +
    v.verified +
    ' observation' +
    (v.verified === 1 ? '' : 's') +
    (v.cases ? ' and ' + v.cases + ' ' + caseUnit(r, v.cases) : '') +
    '.'
  )
}
