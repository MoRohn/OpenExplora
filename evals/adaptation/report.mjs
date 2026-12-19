export function paired(rows, metric) {
  const blocks = Object.values(Object.groupBy(rows, (x) => x.block))
  const data = blocks.map((b) => [b.reduce((s, r) => s + metric(r), 0), b.length])
  let seed = 17
  const draws = Array.from({ length: 2000 }, () => {
    let sum = 0,
      n = 0
    for (let i = 0; i < data.length; i++) {
      const [x, k] =
        data[
          Math.floor(
            ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * data.length,
          )
        ]
      sum += x
      n += k
    }
    return sum / n
  }).sort((a, b) => a - b)
  const d = rows.map(metric)
  return {
    mean: d.reduce((a, b) => a + b) / d.length,
    interval: [draws[49], draws[1949]],
    positive: d.filter((x) => x > 0).length,
    negative: d.filter((x) => x < 0).length,
    min: Math.min(...d),
    max: Math.max(...d),
  }
}
export const summarize = (report) =>
  JSON.stringify(report, (k, v) => (typeof v === 'number' ? +v.toFixed(7) : v), 2) + '\n'
