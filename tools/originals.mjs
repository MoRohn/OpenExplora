import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline'
import { academic } from '../engine/academic.mjs'
const [path, ...ids] = process.argv.slice(2)
if (!path || !ids.length || ids.some((x) => !/^[-a-f0-9]{36}$/.test(x)))
  throw Error('Specify a local archive and explicit run IDs.')
const db = new DatabaseSync(path, { readOnly: true })
const answer = academic(db, new Set(ids))
for await (const line of createInterface({ input: process.stdin })) {
  try {
    if (line.length > 8192) throw Error()
    const response = answer(JSON.parse(line))
    if (response) console.log(JSON.stringify(response))
  } catch {
    console.log(
      JSON.stringify({
        id: null,
        jsonrpc: '2.0',
        error: { code: -32700, message: 'Invalid request' },
      }),
    )
  }
}
db.close()
