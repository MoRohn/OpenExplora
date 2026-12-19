// A fixed split and two prespecified rules. Test labels never enter the experiment.
const check = (ok) => {
  if (!ok)
    throw Error(
      'Use a Class training table and a Sample test table with the same 3–32 numeric features in order. Keep the answer key separate. Use unique test IDs and at most 500 rows in each table.',
    )
}
export function splitTables(sources) {
  check(sources.length === 2)
  function read(key) {
    const source = sources.find((s) => s.text.startsWith(key + ','))
    check(source)
    const [header, ...lines] = source.text.trim().split(/\r?\n/)
    const names = header
      .split(',')
      .slice(1)
      .map((x) => x.trim())
    check(
      names.length >= 3 &&
        names.length <= 32 &&
        new Set(names).size === names.length &&
        names.every((x) => x && !/^(class|sample|target|label|truth|answer)$/i.test(x)),
    )
    check(lines.length && lines.length <= 500)
    const rows = lines.map((line) => {
      const [id, ...values] = line.split(',').map((x) => x.trim())
      check(
        id &&
          id.length <= 96 &&
          !id.includes('"') &&
          values.length === names.length &&
          values.every(
            (x) =>
              /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x) && Math.abs(Number(x)) <= 1e12,
          ),
      )
      return { id, values: values.map(Number) }
    })
    return { names, rows }
  }
  const train = read('Class'),
    test = read('Sample')
  check(JSON.stringify(train.names) === JSON.stringify(test.names))
  check(
    new Set(train.rows.map((x) => x.id)).size >= 2 &&
      new Set(test.rows.map((x) => x.id)).size === test.rows.length,
  )
  return { train: train.rows, test: test.rows, features: train.names }
}
export function classify(r, event) {
  const { train, test, features } = splitTables(r.sources)
  if (!r.steps.length)
    return event(
      'Locked ' + train.length + ' training rows and ' + test.length + ' unlabeled samples.',
      'Compare raw Euclidean distances with two features and all features. Break ties by the earliest training row.',
      { features, train: train.length, test: test.length },
    )
  const nearest = (x, n) => {
    let best = Infinity,
      row = -1,
      ties = 0
    for (const [i, t] of train.entries()) {
      let distance = 0
      for (let j = 0; j < n; j++) distance += (x[j] - t.values[j]) ** 2
      if (distance < best) {
        best = distance
        row = i
        ties = 1
      } else if (distance === best) ties++
    }
    return { label: train[row].id, row: row + 2, ties }
  }
  const predictions = test.map((x) => ({
    sample: x.id,
    first: nearest(x.values, 2),
    all: nearest(x.values, features.length),
  }))
  const changed = predictions.filter((x) => x.first.label !== x.all.label).length
  return event(
    'The two rules disagree on ' + changed + ' of ' + test.length + ' samples.',
    'Score both prediction columns against a separately held answer key before dropping features.',
    { predictions, count: test.length, changed, features, comparisons: train.length * test.length },
    true,
  )
}
