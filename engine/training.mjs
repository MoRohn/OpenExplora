import { safety } from '../web/safety.js'
import { checkpoint, parseSeries } from './outlook.mjs'
import { execFileSync } from 'node:child_process'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { spec, museHome } from './model.mjs'
import { measured } from './lessons.mjs'
import {
  renameSync,
  existsSync,
  readFileSync,
  statfsSync,
  rmSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { ground, plane } from './figure.mjs'
import { pack } from './record.mjs'
import { worker } from './queue.mjs'
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
export function trainer(db, dir, reader) {
  const ledger = db.lessons
  const home = museHome(dir)
  const python = join(home, 'env/bin/python')
  const kit = 'learning/open'
  const ready = () => reader.status().installed
  function manifest(role) {
    const meta = read(kit + '/manifest.json')
    if (
      meta.baseSHA256 !== spec.sha256 ||
      meta.policy !== sha('learning/policy.py') ||
      meta[role].adapter !== sha(join(kit, role + '.safetensors'))
    )
      throw Error('Helper checksum mismatch')
    return meta[role].adapter
  }
  let state = 'Idle',
    child = null,
    active = null,
    last = '',
    job = null
  const local = (id) => join(dir, 'private', id)
  let building = false
  function stop() {
    if (building) {
      building = false
      child?.kill()
    }
    if (active) {
      mkdirSync(local(active), { recursive: true })
      writeFileSync(join(local(active), 'pause'), 'pause')
      if (reader.status().busy) void reader.close()
    }
  }
  function call(command, args, input, timeout = 30000) {
    if (child) throw Error('Another local model operation is running.')
    return new Promise((resolve, reject) => {
      let result = ''
      const proc = (child = spawn(command, args, {
        timeout,
        env: {
          HOME: process.env.HOME,
          PATH: '/opt/homebrew/bin:/usr/bin:/bin',
          PYTHONNOUSERSITE: '1',
          PYTHONDONTWRITEBYTECODE: '1',
          HF_HUB_OFFLINE: '1',
          OMP_NUM_THREADS: '2',
        },
        stdio: ['pipe', 'pipe', 'ignore'],
      }))
      proc.stdout.on('data', (b) => {
        result += b
        if (result.length > (building ? 400000 : 50000)) proc.kill()
      })
      proc.stdin.on('error', () => {})
      proc.on('error', reject)
      proc.on('close', (code) => {
        if (child === proc) child = null
        try {
          if (code) throw Error('Local worker unavailable. Check setup and free memory.')
          resolve(result ? JSON.parse(result) : {})
        } catch (e) {
          reject(e)
        }
      })
      proc.stdin.end(JSON.stringify(input))
    })
  }
  function pressure() {
    if (process.platform !== 'darwin') return true
    try {
      return (
        Number(
          execFileSync('/usr/bin/memory_pressure', ['-Q'], {
            encoding: 'utf8',
            timeout: 1500,
          }).match(/free percentage: (\d+)/)?.[1] || 0,
        ) < 15
      )
    } catch {
      return true
    }
  }
  function status() {
    const s = ledger.status()
    return {
      ...s,
      ready: ready(),
      availableSeconds: Math.floor(db.remaining() / 1000),
      inspection: db.knowledge?.dated?.book.status(),
      serviceMiB: Math.round(process.memoryUsage.rss() / 1048576),
      busy: state,
      lastMessage: last,
      next: !s.enabled
        ? 'Private learning paused'
        : !ready()
          ? 'Install Muse Glimmer 1.5'
          : s.last?.state === 'running'
            ? 'Resume the interrupted window'
            : s.available || s.inquiry?.due || s.research?.due
              ? 'Check resources and run a private window'
              : 'Wait for four distinct verified examples of one kind',
      version: s.policy === 'trial' ? 'Plot assistant' : s.policy,
      model: spec.name,
      loaded: reader.status().loaded,
    }
  }
  function rollback(reason) {
    db.knowledge?.dated?.book.reset()
    ledger.resetResearch()
    ledger.set('glimmerPlot', 'baseline')
    ledger.set('glimmerMeasurement', 'base')
    last = reason
  }
  function integrity() {
    for (const role of ['plot', 'measurement']) {
      const key = role === 'plot' ? 'glimmerPlot' : 'glimmerMeasurement'
      const status = ledger.status()
      if ((role === 'plot' ? status.policy : status.measurement) !== 'trial') continue
      try {
        manifest(role)
      } catch {
        ledger.set(key, 'base')
        last = 'Invalid ' + role + ' helper. Restored Glimmer.'
      }
    }
  }
  if (reader.status().installed) integrity()
  async function command(action, id) {
    if (['exclude', 'rollback', 'pause'].includes(action)) {
      stop()
      db.retrieval?.revoke()
    }
    if (action === 'pause') {
      ledger.set('enabled', 'no')
      stop()
    } else if (action === 'enable') {
      ledger.set('enabled', 'yes')
    } else if (action === 'exclude') {
      stop()
      if (job) await job
      ledger.revoke(id)
    } else if (action === 'rollback') rollback('Restored the deterministic checker.')
    else if (['trial', 'base', 'measure', 'unmeasure'].includes(action)) {
      if (!ready()) throw Error('Install Muse Glimmer first.')
      if (child || job || reader.status().busy)
        throw Error('Wait for the current operation to finish.')
      const plot = ['trial', 'base'].includes(action)
      const trial = ['measure', 'trial'].includes(action)
      if (trial) manifest(plot ? 'plot' : 'measurement')
      ledger.set(plot ? 'glimmerPlot' : 'glimmerMeasurement', trial ? 'trial' : 'base')
      last = ''
    } else throw Error('Unknown learning action')
    return status()
  }
  async function decide(s, limit, region) {
    plane(s.text)
    stop()
    if (job) await job
    if (child || reader.status().busy) return
    integrity()
    const kind = ledger.status().policy
    if (kind === 'baseline' || !ready()) return
    const settleActivity = db.beginActivity('plot')
    const start = performance.now()
    state = 'Checking a plot'
    try {
      const reply = await reader.run('decision', {
        region,
        case: { image: s.text },
        trial: kind === 'trial',
        timeout: Math.min(limit, 90000),
      })
      if (kind !== ledger.status().policy) return
      return { ...reply, ms: Math.ceil(performance.now() - start) }
    } catch (error) {
      last = 'Glimmer unavailable or out of time. Used the independent scan.'
      return {
        failed: true,
        reason: error.code || 'runtime',
        metrics: error.metrics,
        ms: Math.ceil(performance.now() - start),
      }
    } finally {
      settleActivity()
      state = 'Idle'
    }
  }
  function idle() {
    if (
      job ||
      child ||
      !ready() ||
      !ledger.status().enabled ||
      db.remaining() < 30000 ||
      db.pressure('keep')
    )
      return
    const build = db.retrieval?.status().some((x) => x.state === 'queued')
    const readyForTrial = ledger.status().research?.due || ledger.status().inquiry?.due
    if (!build && !readyForTrial && !ledger.pending() && !ledger.status().available) return
    if (db.list('').some((x) => x.status === 'queued') || reader.status().busy || pressure()) return
    const disk = statfsSync(dir)
    if (disk.bavail * disk.bsize < 5e9) return
    if (readyForTrial && !ledger.pending()) {
      const settleActivity = db.beginActivity('optimize')
      const start = performance.now()
      try {
        ledger.optimize()
      } finally {
        settleActivity()
      }
      return
    }
    if (build && !ledger.pending() && !ledger.status().available) {
      const start = performance.now()
      const task = db.retrieval.pending()
      if (!task) return
      const settleActivity = db.beginActivity('prefix')
      building = true
      state = 'Distilling a private source index'
      job = call(
        python,
        ['-B', 'learning/cartridge.py'],
        task.data,
        Math.min(15000, db.remaining()),
      )
        .then((prefix) => {
          if (building && ledger.status().enabled) db.retrieval.commit(task, prefix)
        })
        .catch(() => {
          if (building) {
            db.retrieval.commit(task, null)
            last = 'Private index trial failed. Originals remain available.'
          }
        })
        .finally(() => {
          building = false
          state = 'Idle'
          job = null
          settleActivity()
        })
      return
    }
    const w = ledger.reserve()
    if (!w) return
    active = w.id
    state = 'Checking inputs and training privately'
    const out = local(w.id)
    const settleActivity = db.beginActivity('train', w.id)
    const start = performance.now()
    rmSync(join(out, 'pause'), { force: true })
    job = (async () => {
      const refs = JSON.parse(w.inputs)
      const role = refs[0].family
      const series = ['annual', 'sensor'].includes(role)
      const candidate = series ? 'candidate.json' : 'candidate.safetensors'
      const parent = refs[0].parent
      const prior = parent && ledger.parent(parent)
      const paused = () =>
        existsSync(join(out, 'pause')) || !ledger.status().enabled || ledger.pending()?.id !== w.id
      if (
        parent &&
        (!prior ||
          prior.base !== (series ? checkpoint : spec.sha256) ||
          sha(join(local(parent), candidate)) !== prior.weights ||
          sha(join(local(parent), 'replay.json')) !== prior.replay)
      )
        throw Error('Invalid ancestor')
      const remaining = () => Math.floor(db.remaining() - (performance.now() - start))
      const records = []
      mkdirSync(out, { recursive: true })
      // Keep first readings stable across restarts, including a change of date in
      // the upstream chat template. Validate evidence and reward on every retry.
      for (const ref of JSON.parse(w.inputs)) {
        const r = db.get(ref.run)
        if (
          !r || safety(r) ||
          r.status !== 'complete' ||
          r.imported ||
          ledger.inspect(ref.run)?.state !== 'reserved'
        )
          throw Error('Ineligible input')
        await worker('verify', pack(r))
        if (paused() || remaining() < 5000) return
        if (series) {
          const parsed = parseSeries(r.sources)
          if (
            ref.family !== role ||
            r.plan.method !== 'outlook' ||
            (role === 'sensor') !== (parsed.step === 6)
          )
            throw Error('Changed series')
          records.push(parsed.values)
          continue
        }
        const image = r.plan.method === 'figure' ? r.sources[0].text : null
        const values = measured(r)
        const input = image ? { image } : { values }
        if (!image && !values) throw Error('Missing checked pair')
        const target = image
          ? 'ABC'.indexOf(ground(image).choice)
          : values[0] === values[1]
            ? 2
            : values[0] > values[1]
              ? 0
              : 1
        const cached = r.plan.policy
        const voteFile = join(out, ref.source + '.json')
        const key = createHash('sha256')
          .update(JSON.stringify([spec.sha256, input]))
          .digest('hex')
        const saved = existsSync(voteFile) ? read(voteFile) : null
        if (saved && (saved.key !== key || !['A', 'B', 'C'].includes(saved.vote)))
          throw Error('Changed reading')
        const vote = saved
          ? saved.vote
          : image && cached?.base === spec.sha256
            ? cached.first
            : (await reader.run('decision', { case: input, timeout: Math.min(60000, remaining()) }))
                .first
        if (paused()) return
        if (!saved) {
          writeFileSync(voteFile + '.tmp', JSON.stringify({ key, vote }), { mode: 0o600 })
          renameSync(voteFile + '.tmp', voteFile)
        }
        records.push({ input, target, vote })
      }
      if (paused() || remaining() < 1000) return
      const result = await call(
        series ? process.execPath : python,
        series ? ['learning/local-series.mjs', out] : ['-B', 'learning/private.py', out],
        {
          records,
          ...(series ? { role } : {}),
          parent: parent || null,
          arms: refs[0].controller ? ledger.parent(refs[0].controller)?.arms : null,
        },
        Math.min(remaining(), 60000),
      )
      if (result.paused || paused()) return
      if (
        !result.weights ||
        sha(join(out, candidate)) !== result.weights ||
        (series && sha(join(out, 'replay.json')) !== result.replay)
      )
        throw Error('Candidate unavailable')
      ledger.finish(w, { ...result, ms: Math.ceil(performance.now() - start) })
    })()
      .catch(() => {
        if (ledger.pending()?.id !== w.id) {
          rmSync(out, { force: true, recursive: true })
          return
        }
        if (existsSync(join(out, 'pause'))) return
        ledger.finish(w, { error: 'Window failed integrity or execution checks.' })
        last = 'Private training failed. Active weights unchanged.'
      })
      .finally(() => {
        if (ledger.pending()?.id !== w.id && ledger.status().last?.state === 'revoked')
          rmSync(out, { force: true, recursive: true })
        settleActivity()
        active = null
        job = null
        state = 'Idle'
      })
  }
  return {
    idle,
    stop,
    status,
    command,
    decide,
    yieldPrefix: async () => {
      if (!building) return
      stop()
      if (job) await job
    },
    busy: () => !!child || !!job,
    close: async () => {
      stop()
      child?.kill()
      if (job) await job
    },
  }
}
