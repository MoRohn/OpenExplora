// Public archive only. The restored directory must be new. Never roll user data
// back as a side effect of switching the application version.
import { createHash } from 'node:crypto'
import { openSync, readSync, closeSync } from 'node:fs'
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { verify, pack, hash } from '../engine/record.mjs'
import { documents } from '../web/outputs.js'

function digest(path) {
  const h = createHash('sha256'),
    chunk = Buffer.alloc(1048576),
    fd = openSync(path, 'r')
  try {
    for (;;) {
      const n = readSync(fd, chunk, 0, chunk.length, null)
      if (!n) break
      h.update(chunk.subarray(0, n))
    }
  } finally {
    closeSync(fd)
  }
  return h.digest('hex')
}
function inspect(file, dir) {
  const db = new DatabaseSync(file, { readOnly: true })
  let records = 0,
    verified = 0,
    newest = 0
  try {
    const schema = db.prepare('pragma user_version').get().user_version
    if (
      db.prepare('pragma integrity_check').get().integrity_check !== 'ok' ||
      ![1, 2, 3].includes(schema)
    )
      throw Error('Unsupported or unhealthy archive')
    const receipts = db.prepare('select count(*) n,max(created) latest from receipts').get()
    newest = db.prepare('select max(updated) t from runs').get().t ?? receipts.latest
    for (const { record } of db.prepare('select record from runs').iterate()) {
      const r = JSON.parse(record)
      if (r.visibility !== 'public') throw Error('This tool accepts public records only')
      records++
      if (r.status === 'complete') {
        const pkg = pack(r)
        if (!verify(pkg).verified || !documents(pkg)['finding.md'])
          throw Error('Replay or export failed')
        verified++
      }
      for (const s of r.sources) {
        if (hash(s.text) !== s.sha256) throw Error('Changed evidence')
        if (dir) writeFileSync(join(dir, s.sha256), s.text, { mode: 0o600 })
      }
    }
    return { schema, records, verified, receipts: receipts.n, newest }
  } finally {
    db.close()
  }
}
export async function snapshot(publicDir, destination, release) {
  if (!release || !existsSync(join(publicDir, 'archive.sqlite')))
    throw Error('Expected a release and public store')
  const source = new DatabaseSync(join(publicDir, 'archive.sqlite'), { readOnly: true })
  const target = join(destination, 'archive.sqlite')
  try {
    source.prepare('select count(*) from receipts').get()
    mkdirSync(destination, { mode: 0o700 })
    await backup(source, target)
  } finally {
    source.close()
  }
  const meta = {
    version: 1,
    release,
    saved: Date.now(),
    sha256: digest(target),
    ...inspect(target),
  }
  writeFileSync(join(destination, 'snapshot.json'), JSON.stringify(meta), {
    flag: 'wx',
    mode: 0o600,
  })
  return meta
}
export function restore(snapshot, empty) {
  const meta = JSON.parse(readFileSync(join(snapshot, 'snapshot.json')))
  const file = join(snapshot, 'archive.sqlite')
  if (meta.version !== 1 || meta.schema !== 3 || digest(file) !== meta.sha256)
    throw Error('Incompatible snapshot')
  mkdirSync(empty, { mode: 0o700 })
  const target = join(empty, 'archive.sqlite')
  copyFileSync(file, target)
  const result = inspect(target, empty)
  if (
    result.schema !== meta.schema ||
    result.records !== meta.records ||
    result.verified !== meta.verified ||
    result.receipts !== meta.receipts
  )
    throw Error('Incomplete recovery')
  return result
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.umask(0o077)
  const [action, source, dest, release] = process.argv.slice(2)
  if (!['snapshot', 'restore'].includes(action) || !source || !dest)
    throw Error('Expected snapshot publicDir newDirectory release or restore snapshot newDirectory')
  console.log(
    action === 'snapshot'
      ? await snapshot(resolve(source), resolve(dest), release)
      : restore(resolve(source), resolve(dest)),
  )
}
