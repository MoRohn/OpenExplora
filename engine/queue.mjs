import { forecastInput } from './predictions.mjs'
import { memory } from './learning.mjs'
import { kernel, accelerated } from './kernel.mjs'
import { observe } from './observe.mjs'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { directive, hash, requireThat } from './record.mjs'
export function worker(action, data, timeout = 10000) {
  const planner = action === 'forecast'
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--permission',
        ...(planner
          ? [
              '--allow-fs-read=' + join(process.cwd(), 'engine/predictions.mjs'),
              '--allow-fs-read=' + join(process.cwd(), 'engine/forecast.mjs'),
            ]
          : [
              '--allow-fs-read=' + join(process.cwd(), 'engine'),
              '--allow-fs-read=' + join(process.cwd(), 'web/plans.js'),
              '--allow-fs-read=' + join(process.cwd(), 'web/story.js'),
            ]),
        '--max-old-space-size=96',
        planner ? 'engine/forecast.mjs' : 'engine/worker.mjs',
      ],
      { timeout: Math.max(1, Math.min(10000, Math.floor(timeout))), env: { LANG: 'en_US.UTF-8' } },
    )
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (b) => {
      out += b
      if (out.length > 2000000) child.kill()
    })
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('error', reject)
    child.on('close', () => {
      try {
        const { result, error } = JSON.parse(out)
        if (error) reject(Error(error))
        else resolve(result)
      } catch {
        reject(Error('Worker exhausted its budget.'))
      }
    })
    child.stdin.end(JSON.stringify({ action, data }))
  })
}
function pressure(dir, mode) {
  if (fs.statfsSync(dir).bavail * fs.statfsSync(dir).bsize < 1e9) return 'Low disk space'
  if (mode === 'once') return ''
  if (process.platform !== 'darwin') return mode === 'idle' ? 'Idle detection requires macOS' : ''
  const read = (cmd, args) => execFileSync(cmd, args, { timeout: 2000, encoding: 'utf8' })
  try {
    if (read('/usr/bin/pmset', ['-g', 'batt']).includes('Battery Power'))
      return 'Waiting for AC power'
    if (/CPU_Speed_Limit\s*=\s*(?!100\b)\d+/.test(read('/usr/bin/pmset', ['-g', 'therm'])))
      return 'Waiting for thermal headroom'
    if (
      mode === 'idle' &&
      Number(
        read('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '1', '-r']).match(
          /"HIDIdleTime" = (\d+)/,
        )?.[1] || 0,
      ) < 60e9
    )
      return 'Waiting for one minute of inactivity'
  } catch {
    return 'Power state unavailable'
  }
  return ''
}
export function queue(dir, revision, isPublic = false) {
  const db = new DatabaseSync(join(dir, 'archive.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,record TEXT,owner TEXT,updated INTEGER);
 CREATE VIRTUAL TABLE IF NOT EXISTS library USING fts5(id UNINDEXED,question,summary);
 CREATE INDEX IF NOT EXISTS ready ON runs(json_extract(record,'$.status'),updated);
 CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY, ms REAL);`)
  const get = (id) =>
    JSON.parse(db.prepare('SELECT record FROM runs WHERE id=?').get(id)?.record || 'null')
  const knowledge = memory(db, get, isPublic)
  knowledge.seed()
  function save(r, owner = '') {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        'INSERT INTO runs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET record=excluded.record,updated=excluded.updated',
      ).run(r.id, JSON.stringify(r), owner, Date.now())
      db.prepare('DELETE FROM library WHERE id=?').run(r.id)
      db.prepare('INSERT INTO library VALUES(?,?,?)').run(
        r.id,
        r.question,
        r.steps.at(-1)?.observation || '',
      )
      if (r.status === 'complete') knowledge.index(r)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return r
  }
  function create(input, owner = '', model = null, history = null) {
    const d = directive(input)
    if (history)
      requireThat(
        history.steps.every(
          (s) =>
            s.usage &&
            Object.keys(s.usage).every((k) => ['kernel', 'ms', 'wallMs', 'peakKiB'].includes(k)),
        ),
        'Missing or invalid resource usage',
      )
    if (isPublic) {
      requireThat(
        input.consent === true && d.plan.mode === 'once' && d.plan.max <= 6 && d.plan.seconds <= 60,
        'Confirm public reuse and the demo limits.',
      )
      requireThat(
        !/(?:[\w.+-]+@[\w.-]+\.\w+|(?:password|secret|token|api.?key)\s*[:=]|sk-[\w-]{12,}|https?:\/\/|BEGIN .*PRIVATE KEY)/i.test(
          JSON.stringify(d),
        ),
        'Remove links, identifiers and secrets. Use local mode for restricted data.',
      )
      requireThat(
        !db.prepare('SELECT 1 FROM runs WHERE owner=?').get(owner),
        'This session has used its public investigation.',
      )
      requireThat(
        db.prepare('SELECT count(*) n FROM runs WHERE updated>?').get(Date.now() - 60000).n < 12,
        'The demo is busy. Try later.',
      )
    }
    for (const s of d.sources) {
      const path = join(dir, s.sha256)
      if (!fs.existsSync(path)) fs.writeFileSync(path, s.text)
    }
    const parent = input.parent
    const linked = typeof parent === 'string' && /^[a-f0-9-]{36}$/.test(parent) ? parent : null
    const previous =
      d.plan.method === 'discovery' &&
      db
        .prepare(
          "SELECT 1 FROM runs WHERE json_extract(record,'$.plan.method')='discovery' AND json_extract(record,'$.steps[0].artifact.design.type')=? AND json_array_length(record,'$.steps')>=3 LIMIT 1",
        )
        .get(d.sources[0].text.startsWith('Packing') ? 'packing' : 'timing')
    return save(
      {
        id: randomUUID(),
        ...(previous || (history && d.plan.method === 'discovery') ? { repeatStudy: true } : {}),
        created: new Date().toISOString(),
        revision,
        environment: {
          node: process.version,
          arch: process.arch,
          platform: process.platform,
          kernel,
        },
        visibility: isPublic ? 'public' : 'local',
        parent: linked,
        ...d,
        model,
        imported: history
          ? {
              revision: history.revision,
              sha256: hash(JSON.stringify(history)),
              observations: history.steps.length,
            }
          : null,
        steps: history?.steps || [],
        status: history ? (history.status === 'complete' ? 'complete' : 'paused') : 'queued',
      },
      owner,
    )
  }
  function list(q = '') {
    const sql = `SELECT runs.id,question,summary,json_extract(record,'$.status') status,updated,json_extract(record,'$.parent') parent FROM runs JOIN library ON runs.id=library.id `
    return db
      .prepare(sql + (q ? 'WHERE library MATCH ? ' : '') + 'ORDER BY updated DESC LIMIT 100')
      .all(...(q ? ['"' + q.replaceAll('"', '""') + '"*'] : []))
  }
  const owns = (id, owner) =>
    !isPublic || db.prepare('SELECT owner FROM runs WHERE id=?').get(id)?.owner === owner
  function control(id, action, owner) {
    const r = get(id)
    requireThat(
      r &&
        owns(id, owner) &&
        {
          pause: ['queued', 'waiting'],
          resume: ['paused', 'failed'],
          stop: ['queued', 'waiting', 'paused'],
        }[action]?.includes(r.status),
      'This action is unavailable.',
    )
    r.status = { pause: 'paused', resume: 'queued', stop: 'stopped' }[action]
    delete r.reason
    return save(r)
  }
  let busy = false
  async function tick() {
    if (busy) return
    busy = true
    try {
      const found = db
        .prepare(
          "SELECT id FROM runs WHERE json_extract(record,'$.status') ='queued' OR (json_extract(record,'$.status')='waiting' AND updated<?) ORDER BY updated LIMIT 1",
        )
        .get(Date.now() - 15000)
      if (!found) {
        if (
          isPublic ||
          !knowledge.due() ||
          pressure(dir, process.platform === 'darwin' ? 'idle' : 'once')
        )
          return
        const day = new Date().toISOString().slice(0, 10)
        const spent = db.prepare('SELECT ms FROM usage WHERE day=?').get(day)?.ms || 0
        if (spent < (+process.env.OE_DAILY_SECONDS || 900) * 1000) {
          const t = performance.now()
          if (knowledge.maintain())
            db.prepare(
              'INSERT INTO usage VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ms=ms+excluded.ms',
            ).run(day, Math.ceil(performance.now() - t))
        }
        return
      }
      const r = get(found.id),
        day = new Date().toISOString().slice(0, 10)
      const elapsed = db.prepare('SELECT ms FROM usage WHERE day=?').get(day)?.ms || 0
      const reason =
        pressure(dir, r.plan.mode) ||
        (!isPublic && elapsed >= (+process.env.OE_DAILY_SECONDS || 900) * 1000
          ? 'Daily limit reached'
          : '')
      if (reason) {
        r.status = 'waiting'
        r.reason = reason
        save(r)
        return true
      }
      const remaining =
        r.plan.seconds * 1000 - r.steps.reduce((a, s) => a + s.usage.wallMs, r.model?.ms || 0)
      const budget =
        r.plan.method === 'discovery'
          ? Math.min(
              remaining,
              isPublic ? Infinity : (+process.env.OE_DAILY_SECONDS || 900) * 1000 - elapsed,
            )
          : 10000
      if (remaining <= 0) {
        r.status = 'stopped'
        r.reason = 'Time budget reached'
        save(r)
        return true
      }
      const start = performance.now()
      try {
        const level = kernel && r.plan.method === 'packing' ? await accelerated(r) : null
        const step = level
          ? {
              ...observe(r, level),
              usage: { ms: +(performance.now() - start).toFixed(3), peakKiB: null },
            }
          : r.plan.method === 'discovery' &&
              (r.steps.length === 1 ||
                (r.steps.length === 4 && r.steps[0].artifact.design.type === 'packing'))
            ? await worker('forecast', forecastInput(r, new Date().toISOString()), budget)
            : await worker('step', r, budget)
        step.usage.kernel = kernel && r.plan.method === 'packing' ? kernel.name : null
        step.usage.wallMs = Math.round(performance.now() - start)
        db.prepare(
          'INSERT INTO usage VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ms=ms+excluded.ms',
        ).run(day, step.usage.wallMs)
        const latest = get(r.id)
        if (latest.status === 'stopped') return
        r.steps.push(step)
        delete r.reason
        r.status = step.done ? 'complete' : latest.status === 'paused' ? 'paused' : 'queued'
        save(r)
      } catch (e) {
        const spent = Math.ceil(performance.now() - start)
        if (get(r.id)?.status === 'stopped') return
        db.prepare(
          'INSERT INTO usage VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ms=ms+excluded.ms',
        ).run(day, spent)
        r.status = spent >= remaining ? 'stopped' : 'failed'
        r.reason =
          r.status === 'stopped'
            ? 'Time budget reached'
            : isPublic
              ? 'The worker could not finish this test.'
              : e.message
        save(r)
      }
      return true
    } finally {
      busy = false
    }
  }
  return {
    create,
    knowledge,
    remaining() {
      const day = new Date().toISOString().slice(0, 10)
      return Math.max(
        0,
        (+process.env.OE_DAILY_SECONDS || 900) * 1000 -
          (db.prepare('SELECT ms FROM usage WHERE day=?').get(day)?.ms || 0),
      )
    },
    charge(ms) {
      db.prepare(
        'INSERT INTO usage VALUES(?,?) ON CONFLICT(day) DO UPDATE SET ms=ms+excluded.ms',
      ).run(new Date().toISOString().slice(0, 10), ms)
    },
    get,
    control,
    list,
    tick,
    owns,
    close: () => db.close(),
    remove(id) {
      const r = get(id)
      if (!r) return
      knowledge.remove(id)
      db.prepare('DELETE FROM library WHERE id=?').run(id)
      db.prepare('DELETE FROM runs WHERE id=?').run(id)
      for (const s of r.sources)
        if (!db.prepare('SELECT 1 FROM runs WHERE instr(record,?) LIMIT 1').get(s.sha256))
          fs.rmSync(join(dir, s.sha256), { force: true })
    },
  }
}
