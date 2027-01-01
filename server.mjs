import { searchTerms } from './web/source-search.js'
import { measurements } from './engine/primary-service.mjs'
import { guard, safety } from './web/safety.js'
import { serving } from './engine/serving.mjs'
import { allowance } from './engine/governor.mjs'
import { matchesRegion } from './engine/figure.mjs'
import { failure, policyVersion } from './engine/requests.mjs'
import { routesFor } from './web/guide.js'
import { qualify } from './engine/learning.mjs'
import { trainer } from './engine/training.mjs'
import { catalog } from './engine/discovery.mjs'
const searchCatalog = catalog()
import { retrieve } from './engine/links.mjs'
import http from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import {
  writeFileSync,
  createReadStream,
  statSync,
  unlinkSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  statfsSync,
  existsSync,
} from 'node:fs'
import { resolve, join, extname } from 'node:path'
import { cpus, totalmem, platform, arch } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { queue, worker } from './engine/queue.mjs'
import { lite } from './engine/lite.mjs'
import { profile } from './engine/mac-setup.mjs'
import { assistant, spec } from './engine/model.mjs'
import { pack, requireThat, hash, directive } from './engine/record.mjs'
process.umask(0o077)
const demo = process.argv.includes('--public'),
  port = Number(process.env.PORT || (demo ? 4332 : 4331))
if (!demo && (process.env.OE_BIND || '127.0.0.1') !== '127.0.0.1')
  throw Error('Local archives require loopback')
const dir = resolve(process.env.OE_DATA || '.data', demo ? 'public' : 'local')
mkdirSync(dir, { recursive: true })
// One service owns the whole store, including background jobs, across ports and editions.
// A separate SQLite file holds only a process-lifetime OS lock. A crashed process leaves no lease.
const writer = new DatabaseSync(join(dir, '.writer.sqlite'))
try {
  writer.exec('BEGIN IMMEDIATE')
} catch {
  writer.close()
  throw Error('This Library is already open. Quit the other OpenExplora before switching editions.')
}
process.once('exit', () => writer.close())
const revision = hash(
  [
    'server.mjs',
    ...['engine', 'learning', 'web'].flatMap((d) =>
      readdirSync(d, { recursive: true, withFileTypes: true })
        .filter((x) => x.isFile() && !x.name.endsWith('.pyc'))
        .map((x) => join(x.parentPath, x.name)),
    ),
  ]
    .sort()
    .map((p) => hash(readFileSync(p)))
    .join(''),
)
const readerFile = join(dir, 'reader-mode')
const edition =
  !demo && process.env.OE_BUNDLE === '1' && existsSync('edition.txt')
    ? readFileSync('edition.txt', 'utf8').trim()
    : null
let readerMode =
  edition === 'standard'
    ? 'glimmer'
    : edition === 'lite'
      ? 'lite'
      : !demo && existsSync(readerFile) && readFileSync(readerFile, 'utf8') === 'lite'
        ? 'lite'
        : 'glimmer'
const compact = demo ? null : lite(dir)
const previews = new Map(),
  pendingRuns = new Map()
function allowLinkedReview() {
  const policy = db.knowledge.policy()
  return policy ? policy.enabled : qualify().accepted
}
const publicService = demo ? serving(dir, revision) : null
let lanesRunning = 0
let awake = false
function wake() {
  if (demo) {
    while (lanesRunning < publicService.capacity()) {
      lanesRunning++
      setImmediate(async () => {
        try {
          while (lanesRunning <= publicService.capacity()) {
            publicService.beat()
            if (!(await db.tick())) break
            await new Promise((resolve) => setImmediate(resolve))
          }
        } catch {
          console.error('Public scheduler interrupted')
        } finally {
          lanesRunning--
        }
      })
    }
    return
  }
  if (awake) return
  awake = true
  setImmediate(async () => {
    try {
      while (await db.tick()) await new Promise((resolve) => setImmediate(resolve))
    } catch {
      console.error('Queue interrupted')
    } finally {
      awake = false
      if (!demo) {
        db.seedLessons()
        if (readerMode === 'glimmer' && !compact.status().busy) learning.idle()
      }
    }
  })
}
// Send only the event kind and a public record reference to the operator.
function notify(event, id) {
  console.warn(JSON.stringify({ event, id, at: new Date().toISOString() }))
}
const db = queue(dir, revision, demo, {
    edition,
    exclusiveWriter: true,
    notify,
    ...publicService?.policy,
  }),
  model = demo
    ? null
    : edition === 'lite'
      ? {
          status: () => ({ spec, installed: false, loaded: false, busy: false, bytes: 0 }),
          close: async () => {},
        }
      : assistant(dir),
  learning = demo ? null : trainer(db, dir, model)
let stopSampling
if (demo) {
  process.on('SIGUSR2', () => publicService.drain())
  process.on('SIGHUP', () => {
    publicService.resume()
    wake()
  })
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    publicService?.drain()
    stopSampling?.()
    service.close()
    if (demo) {
      const until = Date.now() + 22000
      while (lanesRunning && Date.now() < until) await new Promise((r) => setTimeout(r, 50))
      if (!lanesRunning) db.close()
    }
    await learning?.close()
    await compact?.close()
    await model?.close()
    process.exit(0)
  })
const zip = demo && process.env.OE_MAC_ZIP
const artifact = zip
  ? {
      bytes: statSync(zip).size,
      sha256: hash(readFileSync(zip)),
      version: '0.1.0',
      development: true,
    }
  : null
const archives = new Map()
if (zip) archives.set('/OpenExplora-arm64.zip', zip)
const editions = []
const pins = { Standard: process.env.OE_STANDARD_SHA256, Lite: process.env.OE_LITE_SHA256 }
const release = demo && Object.values(pins).some(Boolean)
if (release) requireThat(process.env.OE_MAC_EDITIONS && !zip, 'Expected the two Mac editions only.')
if (demo && process.env.OE_MAC_EDITIONS) {
  for (const title of ['Standard', 'Lite']) {
    const name = 'OpenExplora-' + title + '-arm64.zip'
    const file = join(process.env.OE_MAC_EDITIONS, name)
    const sha256 = readFileSync(file + '.sha256', 'utf8')
      .trim()
      .split(' ')[0]
    requireThat(/^[a-f0-9]{64}$/.test(sha256), 'Missing edition digest')
    if (release) requireThat(pins[title] === sha256, 'Wrong release digest for ' + title)
    const path = (release ? '/downloads/' + sha256 : '') + '/' + name
    const stat = statSync(file)
    requireThat(stat.isFile() && stat.size > 0, 'Invalid Mac archive')
    archives.set(path, file)
    editions.push({ path, title, sha256, bytes: stat.size, release })
  }
}
const origin = process.env.OE_ORIGIN || 'http://127.0.0.1:' + port
let liveReview = null
const handles = new Map()
let checking = false
async function metered(action, kind = 'preview') {
  requireThat(db.remaining() > 0, 'Daily limit reached')
  const settleActivity = db.beginActivity(kind)
  const start = performance.now()
  try {
    return await action()
  } finally {
    settleActivity()
  }
}
async function verify(pkg) {
  requireThat(!checking, 'Verification in progress. Try again.')
  checking = true
  try {
    return await worker('verify', pkg)
  } finally {
    checking = false
  }
}
function hardware() {
  const disk = statfsSync(dir)
  let power = 'Unknown'
  try {
    power = execFileSync('/usr/bin/pmset', ['-g', 'batt'], { encoding: 'utf8' }).split('\n')[0]
  } catch {}
  return {
    device: profile(dir, model.status().bytes),
    cpu: cpus()[0]?.model,
    ram: Math.round(totalmem() / 2 ** 30),
    disk: Math.floor((disk.bavail * disk.bsize) / 2 ** 30),
    platform: platform() + ' ' + arch(),
    power,
  }
}
async function ocr(buf) {
  return new Promise((ok, no) => {
    const swift = existsSync('./vision')
    const child = spawn(swift ? './vision' : 'tesseract', swift ? [] : ['stdin', 'stdout'], {
      timeout: 15000,
      env: { PATH: '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin' },
    })
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (s) => {
      out += s
      if (out.length > 40000) child.kill()
    })
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('error', () => no(Error('OCR unavailable. Add an extraction by hand.')))
    child.on('close', (code) =>
      code ? no(Error('Could not read this region.')) : ok({ text: out.slice(0, 30000) }),
    )
    child.stdin.end(buf)
  })
}
async function api(req, res, url) {
  const path = url.pathname
  let cookie = req.headers.cookie?.match(/(?:^|; )oe=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!cookie) {
    cookie = randomBytes(32).toString('hex')
    res.setHeader(
      'Set-Cookie',
      'oe=' +
        cookie +
        '; Path=/; HttpOnly; SameSite=Strict' +
        (origin.startsWith('https') ? '; Secure' : ''),
    )
  }
  const owner = hash(cookie)
  if (req.method === 'GET') {
    if (path === '/api/checker') {
      const paths = [
        'LICENSE',
        'NOTICE',
        'engine/classifier.mjs',
        'engine/coverage.mjs',
        'engine/hours-manifest.mjs',
        'engine/figure.mjs',
        'engine/record.mjs',
        'engine/observation-claim.mjs',
        'engine/assembly.mjs',
        'engine/connections.mjs',
        'engine/observe.mjs',
        'engine/research.mjs',
        'engine/context.mjs',
        'engine/study.mjs',
        'engine/governor.mjs',
        'engine/uct.mjs',
        'engine/predictions.mjs',
        'engine/trials.mjs',
        'engine/check.mjs',
        'engine/cost.mjs',
        'engine/packing.mjs',
        'engine/field.mjs',
        'engine/annual-policy.mjs',
        'engine/register.mjs',
        'engine/inquiry.mjs',
        'engine/inquiry-policy.mjs',
        'engine/inquiry-v1.json',
        'engine/outlook.mjs',
        'engine/adaptation.mjs',
        'engine/outlook-v1.json',
        'engine/challenges.mjs',
        'engine/retrieval.mjs',
        'engine/procedure.mjs',
        'engine/judge.mjs',
        'web/design.js',
        'web/plans.js',
        'web/story.js',
        'web/outputs.js',
        'web/provenance.js',
        'web/exhibit.js',
        'web/research-report.js',
        'web/measurements.js',
        'web/style.css',
        'web/story.css',
      ]
      return {
        ...Object.fromEntries(paths.map((p) => [p, readFileSync(p, 'utf8')])),
        'web/roof.svg': readFileSync('web/brand/roof.svg', 'utf8'),
        'verify.mjs': readFileSync('engine/portable.mjs', 'utf8'),
        'package.json': '{"type":"module","private":true}',
      }
    }
    if (path === '/api/info')
      return {
        demo,
        revision,
        availability: publicService?.message(),
        ...(demo
          ? { retention: 'inactive-90d', receiptHours: 24, archiveSchema: 3, inactivityDays: 90 }
          : {}),
        publication: demo ? db.receipt(owner) : null,
        artifact,
        editions,
        firstRun: !demo && process.env.OE_BUNDLE === '1' && !existsSync(join(dir, 'onboarded')),
        policy: db.knowledge.policy(),
        archiveSearch: !demo && !db.retrieval.disabled(),
        hardware: demo ? null : hardware(),
        learning: edition === 'lite' ? null : learning?.status(),
        edition,
        readerMode: demo ? null : readerMode,
        lite: compact?.status(),
        model: demo ? null : model.status(),
      }
    if (!demo && path === '/api/continuity') return db.archive.summary()
    if (path === '/api/runs') {
      const offset = Number(url.searchParams.get('offset'))
      requireThat(Number.isSafeInteger(offset) && offset >= 0, 'Invalid archive page.')
      const page = db.page(url.searchParams.get('q')?.slice(0, 150), offset)
      return url.searchParams.has('offset') ? page : page.items
    }
    if (path.startsWith('/api/runs/')) {
      const r = db.get(path.split('/').pop())
      requireThat(r, 'Exploration not found.')
      if (demo && !url.searchParams.has('poll'))
        requireThat(db.activity(r.id), 'Publication unavailable.')
      return {
        pkg: pack(r),
        ...(!demo
          ? {
              graph: r.study ? db.graph.inspect(r.id) : undefined,
              dated: r.status === 'complete' ? db.dated({ id: r.id }) : null,
              lesson: db.lessons.inspect(r.id),
              recall: db.retrieval.plan(r.id),
              connections: db.archive.connections(r.id),
              standing: db.archive.status(r.id),
              nearby: db.archive.nearby(r),
            }
          : {}),
        watch: db.knowledge.watch(r.id),
        canEdit: db.owns(r.id, owner),
      }
    }
    throw Error('Unknown request')
  }
  requireThat(
    req.method === 'POST' && req.headers['x-openexplora'] === '1' && req.headers.origin === origin,
    'Invalid request origin.',
  )
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    requireThat(size <= (demo ? 262144 : 5000000), 'Request too large.')
    chunks.push(c)
  }
  const buf = Buffer.concat(chunks)
  if (!demo && path === '/api/ocr') return metered(() => ocr(buf), 'ocr')
  const body = guard(JSON.parse(buf))
  if (path === '/api/measurements') {
    requireThat(
      buf.length <= 1024 && Object.keys(body).length === 1,
      'Check the measurement terms.',
    )
    try {
      return await measurements(body.query)
    } catch {
      res.statusCode = 503
      return { error: 'No verified measurements available.' }
    }
  }
  if (demo && path === '/api/activity') {
    requireThat(
      ['carry', 'portable', 'replay', 'outputs'].includes(body.action) && db.activity(body.id),
      'Publication unavailable.',
    )
    return { recorded: true }
  }
  if (demo && path === '/api/report') {
    if (db.report(body.id)) notify('report', body.id)
    return { reported: true }
  }
  if (demo && path === '/api/withdraw') {
    requireThat(db.owns(body.id, owner), 'Only the owner can withdraw this record.')
    db.remove(body.id)
    return { removed: true }
  }
  if (!demo && path === '/api/editions') {
    if (body.handle) {
      const ref = db.knowledge.reopen(Number(body.handle))
      requireThat(ref && ref.position >= 0, 'This source is no longer available.')
      return { source: ref.source }
    }
    const { id, question, except, known, at, historical, today } = body
    requireThat(
      (typeof id === 'string' || (typeof question === 'string' && question.length <= 2000)) &&
        (!except || Number.isSafeInteger(except)),
      'Choose an Exploration or a dated register.',
    )
    return { dated: db.dated({ id, question, except, known, at, historical, today }) }
  }
  if (!demo && path === '/api/memory') {
    if (body.action === 'exclude') {
      learning.stop()
      db.excludeSpan(String(body.id))
      previews.clear()
      handles.clear()
      return { ok: true }
    }
    if (body.action === 'train') {
      requireThat(
        readerMode === 'glimmer' &&
          learning.status().enabled &&
          body.authorized === true &&
          model.status().installed,
        'Enable local learning and confirm rights to these sources.',
      )
      requireThat(db.remaining() >= 30000, 'Insufficient daily time.')
      const key = db.retrieval.request(String(body.key))
      wake()
      return { key }
    }
    if (body.action === 'status') return { builds: db.retrieval.status() }
    requireThat(
      typeof body.question === 'string' && !db.pressure('once'),
      'Search unavailable. Check storage or question.',
    )
    const trial = readerMode === 'glimmer' && body.trial === true && learning.status().enabled
    const preview = await metered(() =>
      db.search(body.question, {
        ms: db.remaining(),
        strategy: body.plan === true ? 'uct' : 'auto',
        raw: body.raw === true,
        trial,
      }),
    )
    if (preview.method === 'research' && !allowLinkedReview()) {
      preview.blocked = preview.reason =
        'Coverage links have been disabled. Review the original records and requalify the search rule.'
    }
    const token = randomBytes(20).toString('hex')
    previews.set(token, preview)
    while (previews.size > 20) previews.delete(previews.keys().next().value)
    return {
      ...preview,
      token,
      builds: db.retrieval.status(preview.selected),
      canTrain: readerMode === 'glimmer' && learning.status().enabled && model.status().installed,
    }
  }
  if (!demo && path === '/api/learning') {
    requireThat(
      readerMode === 'glimmer' || ['pause', 'rollback', 'exclude'].includes(body.action),
      'Switch to Glimmer to manage learning.',
    )
    const result = await learning.command(body.action, body.id)
    if (body.action !== 'enable') previews.clear()
    wake()
    return result
  }
  if (path === '/api/run') {
    if (body.plan?.observations)
      requireThat(
        typeof body.question === 'string' && body.plan.search === searchTerms(body.question),
        'Review the original measurement terms.',
      )
    if (demo)
      requireThat(
        body.retention === 'inactive-90d',
        'Publication terms changed. Reload and review the 90-day inactivity policy before submitting.',
      )
    // Only a local, explicitly linked predecessor can supply follow-up context.
    if (!demo && typeof body.question === 'string') {
      for (const id of [body.parent, body.revisionOf]) {
        if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) continue
        const previous = db.get(id)
        if (previous?.visibility === 'local') guard([previous.question, body.question])
      }
    }
    if (demo || body.ticket === undefined) return submit(null)
    requireThat(
      typeof body.ticket === 'string' && /^[a-f0-9-]{36}$/.test(body.ticket),
      'Bad request ticket.',
    )
    const key = hash(body.ticket),
      fingerprint = hash(buf)
    const prior = db.prior(key) || pendingRuns.get(key)
    if (prior) {
      requireThat(
        prior.fingerprint === fingerprint,
        'This request ticket belongs to different inputs.',
      )
      return prior.promise || { id: prior.run }
    }
    const promise = submit({ key, fingerprint })
    pendingRuns.set(key, { fingerprint, promise })
    try {
      return await promise
    } finally {
      pendingRuns.delete(key)
    }
  }
  async function submit(request) {
    await learning?.yieldPrefix()
    learning?.stop()
    const recall = body.recall && !demo ? previews.get(body.recall) : null
    function validateSnapshot() {
      if (!body.recall) return
      requireThat(
        recall &&
          previews.get(body.recall) === recall &&
          !recall.blocked &&
          recall.epoch === db.retrieval.epoch() &&
          body.question === recall.question &&
          body.plan.method === recall.method &&
          (recall.method !== 'research' || body.plan.lesson === true) &&
          Array.isArray(body.sources) &&
          body.sources.length === recall.items.length &&
          recall.items.every(({ source }, i) =>
            ['text', 'label', 'kind', 'locator'].every((k) => body.sources[i]?.[k] === source[k]),
          ),
        'Archive or draft changed. Search the originals again.',
      )
    }
    validateSnapshot()
    if (body.plan?.method === 'discovery') delete body.plan.suggestions
    if (!demo && body.auto === true && ['research', 'outlook'].includes(body.plan?.method))
      body.plan.study = 'research/1'
    else if (body.plan) delete body.plan.study
    if (body.plan) {
      delete body.plan.links
      if (
        body.plan.study &&
        body.plan.method === 'research' &&
        !body.plan.lesson &&
        db.knowledge.policy()
      )
        body.plan.links = 'direct'
      delete body.plan.feedback
      if (
        body.plan.study &&
        body.plan.method === 'outlook' &&
        /^hour,/i.test(body.sources?.[0]?.text?.trim())
      )
        body.plan.feedback = 'feedback/1'
    }
    if (
      !demo &&
      body.sources?.some?.((s) => s.locator?.startsWith('Series revision ')) &&
      body.revisionOf
    ) {
      const previous = db.get(body.revisionOf)
      const { replaces } = await import('./engine/outlook.mjs')
      requireThat(
        previous?.visibility === 'local' &&
          previous.plan.method === 'outlook' &&
          previous.status === 'complete' &&
          body.sources.length === 1 &&
          replaces(previous.sources[0], body.sources[0]),
        'Change at least one value. Keep the original unit, dates and number of rows.',
      )
    }
    if (!demo && body.plan?.method === 'coverage') {
      if (body.sources.length === 2 && body.parent) {
        const parent = db.get(body.parent)
        requireThat(
          parent?.status === 'complete' &&
            parent.plan.method === 'coverage' &&
            parent.sources[0].text === body.sources[1].text,
          'Confirm the original comparison first.',
        )
      }
      if (body.sources[0]?.kind === 'Correction') {
        const prior = db.get(body.revisionOf)
        const { correction } = await import('./engine/coverage.mjs')
        const source = body.sources[0]
        requireThat(
          prior?.plan.method === 'coverage' &&
            db.archive.status(prior.id)?.current === prior.id &&
            body.plan.mode === 'once' &&
            body.sources.length === 1 &&
            correction(prior.sources[0], { ...source, sha256: hash(source.text) }),
          'Change at least one count or operating flag in the current edition. Keep all dates and units.',
        )
      }
    }
    let plotFailure
    if (body.plan?.method === 'figure') {
      requireThat(!demo, 'Use local mode for plot checks.')
      delete body.plan.policy
      const d = directive({ ...body, plan: { ...body.plan, brief: true } })
      const limit = Math.min(db.remaining(), d.plan.seconds * 1000) - 1500
      if (body.region !== undefined)
        requireThat(
          typeof body.region === 'string' && matchesRegion(d.sources[0].text, body.region),
          'The colour image and monochrome scan differ. Turn off colour review to use the scan.',
        )
      if (readerMode === 'glimmer' && limit > 1000 && !liveReview) {
        liveReview = { owner, ticket: body.ticket }
        try {
          const vote = await learning.decide(d.sources[0], limit, body.region)
          if (vote?.failed) plotFailure = vote
          else body.plan.policy = guard(vote)
        } finally {
          liveReview = null
        }
      }
    }
    const active = readerMode === 'lite' ? compact : model
    if (!demo && body.readerMode)
      requireThat(
        body.readerMode === readerMode,
        'Local reader changed. Review the question again.',
      )
    let draft = handles.get(body.draft)
    const wanted =
      !demo &&
      !draft &&
      (body.readerMode === readerMode || (readerMode === 'glimmer' && body.glimmer === true)) &&
      body.plan?.method !== 'figure'
    const unavailable = (reason, ms = 0, calls = []) => ({
      unavailable: true,
      verdict: 'unavailable',
      policy: readerMode === 'lite' ? 'lite/1' : policyVersion,
      reason,
      ms,
      calls,
    })
    if (plotFailure)
      draft = unavailable(plotFailure.reason, plotFailure.ms, [{ metrics: plotFailure.metrics }])
    if (wanted && !active.status().installed) draft = unavailable('not-installed')
    if (wanted && !draft) {
      const d = directive(body)
      if (
        d.plan.seconds >= 10 &&
        db.remaining() >= Math.min(60, d.plan.seconds) * 1000 &&
        !learning.busy() &&
        !compact.status().busy &&
        !model.status().busy &&
        !liveReview
      ) {
        const settleActivity = db.beginActivity('review', body.ticket)
        const t = performance.now()
        try {
          liveReview = { owner, ticket: body.ticket }
          const machine = profile(dir)
          if (
            machine.thermal ||
            machine.pressure < 15 ||
            (readerMode === 'glimmer' && !machine.capable)
          )
            throw Object.assign(Error('Unavailable under pressure'), { code: 'pressure' })
          const status = learning.status()
          const routes =
            readerMode === 'glimmer' && body.auto === true && !recall && !body.parent
              ? routesFor(d.question, d.sources, d.plan)
              : [d.plan.method]
          draft = await active.run('explore', d, {
            routes,
            reviewMs: d.plan.study ? allowance(d, db.remaining()).reviewMs : undefined,
            measurement: status.measurement === 'trial',
            strategy: status.review.choice,
          })
          if (routes.length > 1 && routes.includes(draft.output.method)) {
            body.plan.method = draft.output.method
          }
          draft.inputHash = hash(JSON.stringify(directive(body)))
        } catch (err) {
          draft = unavailable(failure(err), Math.ceil(performance.now() - t), err.calls)
          if (err.packet) Object.assign(draft, { packet: err.packet, gap: err.message })
        } finally {
          liveReview = null
          settleActivity()
        }
      } else draft = unavailable(learning.busy() || active.status().busy ? 'busy' : 'budget')
    }
    guard(draft)
    if (draft?.proposalHash)
      requireThat(
        draft.proposalHash === hash(JSON.stringify([body.question, body.sources])),
        'Proposal no longer matches these sources.',
      )
    if (draft?.inputHash)
      requireThat(
        draft.inputHash === hash(JSON.stringify(directive(body))),
        'The evidence changed. Refresh the local reading.',
      )
    if (body.plan?.method === 'research' && body.plan.lesson)
      requireThat(
        !demo && (recall ? allowLinkedReview() : db.knowledge.policy()?.enabled),
        'The search rule expired or was rolled back. Reload this Exploration.',
      )
    if (body.plan?.method === 'discovery') {
      delete body.plan.suggestions
      if (!demo && draft?.suggestions) body.plan.suggestions = draft.suggestions
    }
    const intakeMs =
      Array.isArray(body.intakeMs) &&
      body.intakeMs.length === body.sources.length &&
      body.intakeMs.every((x) => x === null || (Number.isSafeInteger(x) && x >= 0 && x < 86400000))
        ? body.intakeMs
        : undefined
    if (draft && intakeMs) draft.intakeMs = intakeMs
    validateSnapshot()
    const r = db.create(
      body,
      owner,
      demo
        ? null
        : body.plan?.method === 'figure' && body.plan?.policy
          ? {
              spec,
              policy: policyVersion,
              task: 'plot',
              intakeMs,
              verdict: 'proposed',
              ms: body.plan.policy.ms,
              version: body.plan.policy.version,
              base: body.plan.policy.base,
              usage: {
                metrics: body.plan.policy.metrics,
                inputTokens: body.plan.policy.inputTokens,
                outputTokens: body.plan.policy.outputTokens,
              },
            }
          : draft,
      null,
      recall,
      request,
    )
    previews.delete(body.recall)
    handles.delete(body.draft)
    wake()
    return { id: r.id }
  }
  if (path === '/api/control') {
    const changed = db.control(body.id, body.action, owner)
    wake()
    return changed
  }
  if (path === '/api/verify') {
    const result = await verify(pack(db.get(body.id)))
    if (demo && result.verified) db.activity(body.id)
    return result
  }
  if (!demo) {
    if (path === '/api/cohort') {
      const { annualAudit } = await import('./engine/cohort.mjs')
      return annualAudit()
    }
    if (path === '/api/directive') {
      const status = db.directiveControl(body.id, body.action)
      wake()
      return status
    }
    if (path === '/api/assembly') {
      const r = db.get(body.id)
      requireThat(r?.assembly || r?.lineage, 'No derived input to check.')
      const result = await verify(pack(r))
      return { ...result.assembly, live: r.imported ? null : db.archive.checkRefs(r) }
    }
    if (path === '/api/recipe') {
      if (body.action === 'recall') return { recipe: db.knowledge.recall(body.role) }
      if (body.action === 'rollback') {
        db.knowledge.remember(body.id, null)
        return { ok: true }
      }
      const run = guard(db.get(body.id))
      requireThat(
        run && !run.imported && run.plan.method === 'discovery' && db.remaining() >= 10000,
        'Choose a local discovery with time left for qualification.',
      )
      const settleActivity = db.beginActivity('qualify', run.id)
      const t = performance.now()
      try {
        await verify(pack(run))
        return db.knowledge.remember(body.id, await worker('qualify', run))
      } finally {
        settleActivity()
      }
    }
    if (path === '/api/catalog') return metered(() => searchCatalog(body.query), 'catalog')
    if (path === '/api/related') return db.knowledge.related(String(body.query || '').slice(0, 500))
    if (path === '/api/lesson') {
      if (body.action !== 'rollback') await verify(pack(guard(db.get(body.id))))
      previews.clear()
      return db.knowledge.learn(body.id, body.action)
    }
    if (path === '/api/onboard') {
      writeFileSync(join(dir, 'onboarded'), '1')
      return { ok: true }
    }
    if (path === '/api/link') return metered(() => retrieve(body.url), 'link')
    if (path === '/api/open-file' && process.env.OE_BUNDLE === '1') {
      requireThat(/^[0-9a-f-]{36}$/.test(body.token), 'Invalid file reference.')
      const file = join(dir, 'inbox', body.token)
      requireThat(statSync(file).size <= 5000000, 'File is too large.')
      const raw = readFileSync(file, 'utf8')
      unlinkSync(file)
      return JSON.parse(raw)
    }
    if (path === '/api/inspect') {
      requireThat(
        body.record?.intake &&
          body.record.visibility === 'local' &&
          body.record.status === 'complete',
        'Choose a completed linked measurement.',
      )
      const proof = await verify(body)
      return { proof, title: pack(body.record).story.title }
    }
    if (path === '/api/import') {
      const candidate = body.record
      requireThat(
        candidate?.status === 'complete' &&
          typeof candidate.revision === 'string' &&
          candidate.revision.length <= 256 &&
          ['local', 'public'].includes(candidate.visibility) &&
          !candidate.intake &&
          (candidate.visibility !== 'public' ||
            (candidate.plan.mode === 'once' &&
              candidate.parent == null &&
              !candidate.imported &&
              !candidate.series &&
              !candidate.lineage &&
              !candidate.assembly &&
              !candidate.model)),
        'Use a complete, independently verifiable record. Public records must be one-time runs without private dependencies.',
      )
      if (candidate.plan.method === 'coverage')
        requireThat(
          body.story && body.challenge !== undefined && body.record.accepted,
          'Missing handoff material.',
        )
      await verify(body)
      const r = body.record
      const imported = db.create({ ...r, parent: r.id }, owner, null, r)
      return { id: imported.id }
    }
    if (path === '/api/reader') {
      const { action } = body
      requireThat(
        !edition || (edition === 'lite' && action === 'install'),
        'This edition includes a fixed reader.',
      )
      requireThat(
        !liveReview && !model.status().busy && !compact.status().busy && !learning.busy(),
        'Wait for the local reader to finish.',
      )
      if (action === 'install') {
        await learning.yieldPrefix()
        requireThat(
          compact.status().runtime && arch() === 'arm64' && platform() === 'darwin',
          'Lite requires its bundled Apple silicon runtime.',
        )
        await model.close()
        compact.run('install').catch(() => {})
      } else if (action === 'remove') {
        await compact.run('remove')
        if (readerMode === 'lite') {
          readerMode = 'glimmer'
          writeFileSync(readerFile, readerMode)
        }
      } else {
        requireThat(['glimmer', 'lite'].includes(action), 'Unknown reader.')
        requireThat(
          action !== 'lite' || compact.status().verified,
          'Check Lite before selecting it.',
        )
        await learning.yieldPrefix()
        learning.stop()
        await compact.close()
        await model.close()
        writeFileSync(readerFile, action)
        readerMode = action
        previews.clear()
        handles.clear()
      }
      return { readerMode }
    }
    if (path === '/api/model') {
      if (body.action === 'cancel') {
        requireThat(
          typeof body.ticket === 'string' &&
            body.ticket.length === 36 &&
            liveReview?.owner === owner &&
            liveReview.ticket === body.ticket,
          'Review already ended.',
        )
        await (readerMode === 'lite' ? compact : model).close()
        return { ok: true }
      }
      requireThat(
        !edition || !['repair', 'remove'].includes(body.action),
        'Reinstall the app to repair its built-in reader.',
      )
      requireThat(
        readerMode === 'glimmer' && !compact.status().busy,
        'Choose Glimmer in Local workspace first.',
      )
      await learning.yieldPrefix()
      requireThat(!learning.busy(), 'Wait for the current local model operation.')
      if (['install', 'repair', 'remove'].includes(body.action)) {
        if (body.action === 'remove') {
          await model.run('remove')
          handles.clear()
          previews.clear()
        } else {
          requireThat(db.remaining() > 0, 'Daily limit reached')
          model.run('install', { repair: body.action === 'repair' }).catch(() => {})
        }
        return { ok: true }
      }
      const rivals = body.action === 'rivals'
      const critique = body.action === 'critique'
      const reader = body.action === 'reader' || rivals || critique
      const input = reader ? directive(body.input) : body.input
      requireThat(db.remaining() > 0, 'Daily limit reached')
      if (reader)
        requireThat(
          input.plan.method === (critique ? 'procedure' : rivals ? 'discovery' : 'research') &&
            db.remaining() >= Math.min(60, input.plan.seconds) * 1000,
          'Insufficient daily time for a new local reading.',
        )
      const settleActivity = db.beginActivity('model')
      const start = performance.now()
      let response
      try {
        response = await model.run(
          critique ? 'critique' : rivals ? 'rivals' : reader ? 'reader' : 'propose',
          input,
          {
            measurement: learning.status().measurement === 'trial',
            strategy: db.lessons.review().choice,
          },
        )
      } finally {
        settleActivity()
      }
      guard(response)
      if (reader) response.inputHash = hash(JSON.stringify(input))
      else
        response.proposalHash = hash(
          JSON.stringify([input.question, input.sources ?? input.passages ?? []]),
        )
      const id = randomBytes(16).toString('hex')
      if (handles.size >= 10) handles.delete(handles.keys().next().value)
      handles.set(id, response)
      return { id, output: response.output }
    }
  }
  throw Error('Unavailable operation')
}
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
}
const service = http.createServer(async (req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'self' https://api.openalex.org/works https://en.wikipedia.org/w/api.php https://www.ebi.ac.uk/europepmc/webservices/rest/search; img-src 'self' blob: data:; media-src blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  try {
    const url = new URL(req.url, origin)
    const internalHealth =
      demo &&
      req.method === 'GET' &&
      ['/healthz', '/livez', '/readyz'].includes(req.url) &&
      req.socket.remoteAddress === '127.0.0.1' &&
      req.headers.host === '127.0.0.1:' + port
    requireThat(internalHealth || req.headers.host === new URL(origin).host, 'Use ' + origin)
    if (demo && req.method === 'GET' && ['/livez', '/readyz'].includes(url.pathname)) {
      const ready = url.pathname === '/readyz'
      const status = publicService.status()
      res.writeHead(ready && publicService.paused() ? 503 : 200, {
        'Content-Type': 'application/json',
      })
      const { state, heartbeatAgeMs, monitored, canaryAgeMs, canaryFailures, oldestMs } = status
      const visible = internalHealth
        ? status
        : { state, heartbeatAgeMs, monitored, canaryAgeMs, canaryFailures, oldestMs }
      res.end(JSON.stringify(ready ? { revision, ...visible } : { status: 'live', revision }))
      return
    }
    if (demo && req.method === 'GET' && url.pathname === '/healthz') {
      res.setHeader('Content-Type', 'application/json')
      db.remaining() // Exercise the store as well as the HTTP loop.
      res.end(JSON.stringify({ status: 'ready', revision }))
      return
    }
    if (archives.has(url.pathname) && ['HEAD', 'GET'].includes(req.method)) {
      const file = archives.get(url.pathname)
      const bytes = statSync(file).size
      const item = editions.find((e) => e.path === url.pathname)
      const etag = '"' + (item || artifact).sha256 + '"'
      res.setHeader('ETag', etag)
      const range =
        req.headers['if-range'] && req.headers['if-range'] !== etag ? undefined : req.headers.range
      const span = /^bytes=(\d*)-(\d*)$/.exec(range || '')
      const suffix = span && !span[1]
      const start = suffix ? Math.max(0, bytes - Number(span[2])) : Number(span?.[1] || 0)
      const end = !suffix && span?.[2] ? Math.min(Number(span[2]), bytes - 1) : bytes - 1
      if (range && (!span || start > end)) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + bytes }).end()
        return
      }
      res.writeHead(span ? 206 : 200, {
        'Content-Type': 'application/zip',
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        ...(span ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes } : {}),
        'Content-Disposition': 'attachment; filename="' + url.pathname.split('/').at(-1) + '"',
      })
      if (req.method === 'HEAD') {
        res.end()
        return
      }
      const stream = createReadStream(file, { start, end })
      stream.on('error', () => res.destroy())
      res.on('close', () => stream.destroy())
      stream.pipe(res)
      return
    }
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json')
      const result = await api(req, res, url)
      res.end(JSON.stringify(url.pathname === '/api/checker' ? result : guard(result)))
      return
    }
    if (url.pathname === '/covenant') {
      res.writeHead(308, { Location: '/covenant/' + url.search }).end()
      return
    }
    const versioned = demo && /^\/assets\/([0-9a-f]{64})(\/.*)$/.exec(url.pathname)
    const old = versioned && versioned[1] !== revision
    if (old && !process.env.OE_ASSETS) {
      res.writeHead(404).end()
      return
    }
    const webRoot = old ? join(process.env.OE_ASSETS, versioned[1]) : 'web'
    const name = versioned
      ? versioned[2]
      : ['/', '/covenant/'].includes(url.pathname)
        ? url.pathname + 'index.html'
        : url.pathname
    if (
      !/^\/[\w./-]+$/.test(name) ||
      name.includes('..') ||
      !types[extname(name)] ||
      !statSync(webRoot + name, { throwIfNoEntry: false })?.isFile()
    ) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[extname(name)])
    if (demo && name === '/index.html' && !versioned) {
      res.end(
        readFileSync(webRoot + name, 'utf8').replace(
          /(href|src)="\/(?!\/)/g,
          '$1="/assets/' + revision + '/',
        ),
      )
      return
    }
    if (versioned && !name.endsWith('.html'))
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable')
    else if (demo && /^\/(brand|covenant|vendor)\/[^/]+\.(svg|webp|png|woff2)$/.test(name))
      res.setHeader('Cache-Control', 'public, max-age=3600')
    const stream = createReadStream(webRoot + name)
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  } catch (e) {
    if (e.safety) {
      res.writeHead(422, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ error: e.message, safety: e.safety }))
      return
    }
    const busy = e.message === 'The demo is busy. Try later.'
    if (busy) res.setHeader('Retry-After', '60')
    res.writeHead(busy ? 503 : 400, {
      'Content-Type': 'application/json',
    })
    res.end(
      JSON.stringify({
        error:
          busy && publicService?.message()
            ? publicService.message()
            : e.code
              ? 'Operation unavailable. Check local storage and setup.'
              : e.message,
      }),
    )
  }
})
if (process.argv.includes('--disable-memory')) {
  requireThat(!demo, 'Local archive only')
  db.rebuildMemory(true)
  db.close()
} else if (demo && process.argv.includes('--reindex')) {
  db.rebuildPublic()
  db.close()
} else if (process.argv.includes('--reindex')) {
  requireThat(!demo, 'Local archive only')
  db.rebuildMemory()
  db.archive.rebuild()
  while (await db.backfill()) {}
  while (db.remaining() > 0 && !db.pressure('once')) {
    const t = performance.now()
    if (!db.seedMemory()) break
    db.charge(Math.ceil(performance.now() - t))
  }
  console.log(db.archive.summary().coverage)
  db.close()
} else if (process.argv.includes('--remove') || process.argv.includes('--withdraw')) {
  const withdraw = process.argv.includes('--withdraw')
  if (withdraw)
    requireThat(
      !demo && db.archive.summary().coverage.pending === 0,
      'Finish local backfill before withdrawal.',
    )
  db.remove(process.argv.at(-1), withdraw)
  db.close()
} else
  service.listen(port, process.env.OE_BIND || '127.0.0.1', () => {
    console.log('OpenExplora ' + origin)
    wake()
    if (demo) {
      stopSampling = publicService.start(db, wake)
      db.expire()
      setInterval(() => db.expire(), 15000)
    }
    setInterval(wake, 15000)
  })
