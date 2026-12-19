// Historical descriptions only. Never infer participation from today's installation.
export function roleOf(r) {
  if (!r || r.visibility === 'public') return ''
  const m = r.model
  if (m?.unavailable) {
    const why = {
      pressure: 'memory was low',
      busy: 'the worker was busy',
      timeout: 'the time allowance ran out',
      budget: 'the allowance was too small',
      context: 'the required evidence did not fit',
      invalid: 'the response failed validation',
      incomplete: 'the response was incomplete',
      cancelled: 'the review was cancelled',
      'not-installed': 'no local model was installed',
      unsupported: 'the runtime declined this request',
    }[m.reason]
    return 'No AI answer was used' + (why ? ' because ' + why : ' for this review') + '.'
  }
  if (m?.inherited)
    return (
      'This record retains the AI review history of Exploration ' +
      m.inherited +
      '. No new review was made.'
    )
  const visual = r.plan?.method === 'figure' && r.plan.policy?.base
  if (!visual && !m?.spec?.name) return ''
  const name = m?.spec?.name || 'Muse Glimmer 1.5 30B'
  const who =
    (m?.spec?.author === 'Meta' || m?.spec?.repo?.startsWith?.('meta-models/') || visual
      ? 'Meta’s '
      : '') + name
  if (visual)
    return (
      who +
      ' suggested which mark to inspect first. Two independent pixel scans decided the comparison.'
    )
  if (Array.isArray(m.attempts)) {
    if (!m.attempts.length) return 'Review stopped before a supported reading was available.'
    if (!m.attempts.at(-1)?.valid)
      return (
        who +
        ' attempted the reading. OpenExplora rejected it and used the independent calculation.'
      )
    return (
      who +
      ' reviewed the measurements' +
      (m.attempts.length > 1 ? ' on a second attempt' : '') +
      '. OpenExplora checked the direction and required references.'
    )
  }
  if (m.verdict === 'rejected')
    return who + ' returned a reading that did not pass the source check. It was excluded.'
  if (m.reading?.unknown)
    return who + ' flagged a gap. The sources did not establish a unique reading.'
  if (m.reading)
    return (
      who +
      ' extracted a dated observation. OpenExplora checked the sign, unit, date and source line.'
    )
  if (m.task === 'route')
    return (
      who +
      ' selected ' +
      (m.output?.method === 'table' ? 'a group comparison' : 'an evidence review') +
      '. OpenExplora ran the check.'
    )
  if (!m.output) return ''
  return (
    who +
    ({
      discovery: ' proposed competing explanations. OpenExplora ran the experiments.',
      procedure: ' suggested a challenge to the objective. OpenExplora checked the procedure.',
    }[m.output.method] ||
      ' proposed a hypothesis and a challenge. These AI suggestions are unverified.')
  )
}
export function traceOf(r) {
  const m = r.model
  if (!m) return null
  const list = (items) =>
    Array.isArray(items) ? items.filter((x) => x && typeof x === 'object') : []
  const calls = [
    ...list(m.support?.metrics),
    ...list(m.usage?.metrics),
    ...list(m.calls).flatMap((x) => list(x.metrics)),
    ...list(m.attempts).flatMap((a) => list(a.usage?.metrics)),
  ]
  const sum = (k) => calls.reduce((n, x) => n + (x[k] || 0), 0)
  return {
    policy: m.policy,
    revision: m.spec?.revision,
    runtime: m.spec?.runtime,
    task: m.task,
    origin: m.inherited,
    outcome: m.inherited ? 'reused' : m.verdict || m.reason || 'recorded',
    reason: m.reason,
    verificationMs: m.verificationMs,
    sourceIndices: m.ids,
    intakeMs: m.intakeMs,
    sourceLines: m.lines,
    evidence:m.packet,
    attempts: list(m.attempts).map((a) => ({
      accepted: a.valid,
      reason: a.reason,
      refs: a.answer?.refs,
    })),
    validationMs: m.usage?.validationMs,
    workerWarm: m.usage?.reused,
    retrievalMs: m.retrievalMs,
    assemblyMs: m.assemblyMs,
    elapsedMs: m.ms,
    inputTokens: calls.length ? sum('inputTokens') : m.usage?.inputTokens,
    outputTokens: calls.length ? sum('outputTokens') : m.usage?.outputTokens,
    calls,
  }
}
