// Local operator view. No listening port and no access to the private Library.
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
const db = new DatabaseSync(resolve(process.env.OE_DATA || '.data', 'public', 'archive.sqlite'), {
  readOnly: true,
})
try {
  const items = db
    .prepare(
      `
    SELECT r.id, json_extract(r.record,'$.status') AS status, c.reports AS reported,
      r.updated, count(a.id) AS attempts, coalesce(sum(a.ms),0) AS chargedMs
    FROM runs r JOIN publications c ON c.run=r.id
    LEFT JOIN attempts a ON a.run=r.id
    WHERE c.reports>0 OR json_extract(r.record,'$.status') IN ('stopped','failed','queued','waiting')
    GROUP BY r.id ORDER BY r.updated DESC`,
    )
    .all()
  console.log(JSON.stringify(items))
  if (
    process.argv.includes('--check') &&
    items.some(
      (x) =>
        x.reported ||
        x.status === 'failed' ||
        (['waiting', 'queued'].includes(x.status) && Date.now() - x.updated > 60000),
    )
  )
    process.exitCode = 1
} finally {
  db.close()
}
