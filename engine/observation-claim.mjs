// Exact, bounded validation against the full source. A reference is a source
// index plus an original line, never a model-provided quotation.
const measurement =
  /^(?:(Correction|Revision|Corrected)\s+)?(\d{4}-\d\d-\d\d)\s+([a-z][a-z _-]{0,50}?)\s*=\s*([+-]?\d+(?:\.\d+)?)\s+([a-zµ°%]+(?:\/[a-z]+)?)\s*$/i
export function supportsReading(d) {
  return (
    d.plan.method === 'evidence' &&
    d.sources.length > 0 &&
    d.sources.some((x) =>
      x.text.split(/\r?\n/).some((row) => measurement.test(row.trim()) || /\bmissing\b/i.test(row)),
    )
  )
}
export function checkedReading(d, answer) {
  const matches = []
  let uncertain = false
  for (const [source, s] of d.sources.entries()) {
    for (const [n, row] of s.text.split(/\r?\n/).entries()) {
      const m = measurement.exec(row.trim())
      if (!m) {
        if (
          /\d|\b(?:invalid|unreliable|withdrawn|disregard|except\w*|void|unless|ignore|not|missing|retract\w*|correction|revision|obsolete|wrong|do not)\b/i.test(
            row,
          )
        )
          uncertain = true
        continue
      }
      const [, change, date, field, value, unit] = m
      if (
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date ||
        !Number.isFinite(Number(value))
      )
        uncertain = true
      matches.push({ source, line: n + 1, date, field, value, unit, change: !!change })
    }
  }
  matches.sort((a, b) => b.date.localeCompare(a.date))
  const head = matches[0]
  const clear =
    !uncertain &&
    head &&
    matches.every(
      (x) =>
        x.field === head.field &&
        x.unit === head.unit &&
        (x.value === head.value || (head.change && x.date < head.date)),
    )
  if (!clear)
    return answer?.unknown === true && Object.keys(answer).length === 1 ? { unknown: true } : null
  if (
    answer?.value !== head.value ||
    answer.unit !== head.unit ||
    answer.source !== head.source ||
    Object.keys(answer).length !== 3
  )
    return null
  return {
    value: head.value,
    unit: head.unit,
    field: head.field,
    date: head.date,
    source: head.source,
    line: head.line,
  }
}
