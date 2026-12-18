// A target and comparison star share a detector. Keep the final third sealed
// while choosing an integer cadence, then challenge it with the control.
export function transit(run, event) {
  const lines = (run.sources[0]?.text || '').trim().split('\n')
  const flux = lines.slice(1).map((line, j) => {
    const a = line.split(',')
    return {
      day: +a[0],
      target: +a[1],
      control: +a[2],
      row: j + 2,
      ok: a.length === 3 && a.every((v) => v.trim() && Number.isFinite(+v) && +v >= 0 && +v <= 200),
    }
  })
  if (flux.length < 12 || flux.length > 120 || flux.some((x, i) => !x.ok || x.day !== i + 1))
    return event(
      'The light curve needs a regular time axis.',
      'Supply 12–120 consecutive days starting at 1, with target and comparison brightness in percent.',
      {},
      true,
    )
  const cut = Math.floor((flux.length * 2) / 3)
  const dips = flux.slice(0, cut).filter((x) => x.target < 99)
  if (!dips.length)
    return event(
      'No development reading crossed the 99% threshold.',
      'Collect more observations before claiming a repeat.',
      {},
      true,
    )
  if (!run.steps.length)
    return event(
      dips.length + ' dips appeared in the first ' + cut + ' days.',
      'Search for an exact interval among the early dips, keeping the rest hidden.',
      { cut, dips },
    )
  const periods = []
  for (let p = 2; p <= Math.min(15, Math.floor(cut / 2)); p++) {
    if (
      dips.length >= 3 &&
      flux.slice(0, cut).every((d) => d.target < 99 === ((d.day - dips[0].day) % p === 0))
    )
      periods.push(p)
  }
  if (periods.length !== 1)
    return event(
      'No unique repeat interval survived.',
      'Try a longer independent observation window.',
      { periods },
      true,
    )
  const period = periods[0]
  const predictions = flux
    .slice(cut)
    .filter((x) => (x.day - dips[0].day) % period === 0)
    .map((x) => x.day)
  if (run.steps.length === 1)
    return event(
      'The early dips repeat every ' + period + ' days.',
      'Check the reserved days ' +
        predictions.join(', ') +
        ' and inspect a comparison star for the same dips.',
      { period, predictions },
    )
  const confirmed =
    predictions.length > 0 &&
    flux.slice(cut).every((x) => x.target < 99 === predictions.includes(x.day))
  const shared = flux.filter((x) => x.target < 99 && x.control < 99).map((x) => x.day)
  return event(
    confirmed
      ? 'The ' +
          period +
          '-day pattern repeated. ' +
          shared.length +
          ' dips also affected the comparison star.'
      : 'The predicted pattern broke on the reserved days.',
    shared.length
      ? 'Repeat with a separate instrument to check for shared interference.'
      : 'Use independent follow-up data to distinguish a companion from stellar variability.',
    { flux, confirmed, shared, period, predictions, cut },
    true,
  )
}

// Compare the crude difference with the difference inside each condition.
// Avoid attributing the reversal to a mechanism the sample cannot identify.
export function stratify(run, event) {
  const src = run.sources[0]
  const [head, ...lines] = (src?.text || '').trim().split('\n')
  const rows = lines.map((l, i) => {
    const [id, group, value, condition, ...rest] = l.split(',')
    return {
      id,
      group,
      value: +value,
      condition,
      row: i + 2,
      valid: !!(
        id &&
        group &&
        condition &&
        value?.trim() &&
        !rest.length &&
        Number.isFinite(+value) &&
        Math.abs(+value) < 1e8
      ),
    }
  })
  const groups = [...new Set(rows.map((t) => t.group))],
    conditions = [...new Set(rows.map((t) => t.condition))]
  const unit = head.split(',')[2]
  if (
    !unit ||
    groups.length !== 2 ||
    conditions.length < 2 ||
    conditions.length > 10 ||
    rows.some((x) => !x.valid)
  )
    return event(
      'The rows cannot be matched.',
      'Use four columns for ID, group, numeric value and condition. Include two groups and at least two conditions.',
      {},
      true,
    )
  function contrast(subset, name) {
    const stats = groups.map((group) => {
      const members = subset.filter((r) => r.group === group)
      return {
        group,
        rows: members.map((x) => x.row),
        mean: members.length ? members.reduce((a, r) => a + r.value, 0) / members.length : null,
      }
    })
    return {
      name,
      stats,
      delta: stats.some((x) => x.mean === null) ? null : stats[0].mean - stats[1].mean,
    }
  }
  const pooled = contrast(rows, 'All observations')
  if (!run.steps.length)
    return event(
      groups[0] +
        ' minus ' +
        groups[1] +
        ' is ' +
        Number(pooled.delta.toFixed(2)) +
        ' in ' +
        unit +
        '.',
      'The groups may have been sampled under different conditions. Compare them within each condition.',
      { pooled, unit },
    )
  const matched = conditions.map((c) =>
    contrast(
      rows.filter((x) => x.condition === c),
      c,
    ),
  )
  if (matched.some((x) => x.delta === null))
    return event(
      'A condition lacks a comparison group.',
      'Collect both groups under every condition before comparing.',
      { matched },
      true,
    )
  const reversed = matched.every((x) => x.delta * pooled.delta < 0)
  return event(
    reversed
      ? 'The direction reverses in every matched comparison.'
      : 'The pooled difference does not reverse in every condition.',
    'Sample both groups equally under matched conditions. Other differences may still explain the result.',
    { pooled, matched, reversed, unit, groups },
    true,
  )
}
