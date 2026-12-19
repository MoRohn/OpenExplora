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
import { randomBytes } from 'node:crypto'
import {
  writeFileSync,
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
import { assistant, spec } from './engine/model.mjs'
import { pack, requireThat, hash, directive } from './engine/record.mjs'
process.umask(0o077)
const demo = process.argv.includes('--public'),
  port = Number(process.env.PORT || (demo ? 4332 : 4331))
if (!demo && (process.env.OE_BIND || '127.0.0.1') !== '127.0.0.1')
  throw Error('Local archives require loopback')
const dir = resolve(process.env.OE_DATA || '.data', demo ? 'public' : 'local')
mkdirSync(dir, { recursive: true })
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
const previews = new Map()
function allowLinkedReview() {
  const policy = db.knowledge.policy()
  return policy ? policy.enabled : qualify().accepted
}
let awake = false
function wake() {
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
        learning.idle()
      }
    }
  })
}
const db = queue(dir, revision, demo),
  model = assistant(dir),
  learning = demo ? null : trainer(db, dir, model)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    service.close()
    await learning?.close()
    await model.close()
    process.exit(0)
  })
const origin = process.env.OE_ORIGIN || 'http://127.0.0.1:' + port
let liveReview = null
const handles = new Map()
let checking = false
async function metered(action) {
  requireThat(db.remaining() > 0, 'Daily limit reached')
  const start = performance.now()
  try {
    return await action()
  } finally {
    db.charge(Math.ceil(performance.now() - start))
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
        firstRun: !demo && process.env.OE_BUNDLE === '1' && !existsSync(join(dir, 'onboarded')),
        policy: db.knowledge.policy(),
        archiveSearch: !demo && !db.retrieval.disabled(),
        hardware: demo ? null : hardware(),
        learning: learning?.status(),
        model: demo ? null : model.status(),
      }
    if (!demo && path === '/api/continuity') return db.archive.summary()
    if (path === '/api/runs') return db.list(url.searchParams.get('q')?.slice(0, 150))
    if (path.startsWith('/api/runs/')) {
      const r = db.get(path.split('/').pop())
      requireThat(r, 'Exploration not found.')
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
    requireThat(size <= 5000000, 'Request too large.')
    chunks.push(c)
  }
  const buf = Buffer.concat(chunks)
  if (!demo && path === '/api/ocr') return metered(() => ocr(buf))
  const body = JSON.parse(buf)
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
        learning.status().enabled && body.authorized === true && model.status().installed,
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
    const trial = body.trial === true && learning.status().enabled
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
      canTrain: learning.status().enabled && model.status().installed,
    }
  }
  if (!demo && path === '/api/learning') {
    const result = await learning.command(body.action, body.id)
    if (body.action !== 'enable') previews.clear()
    wake()
    return result
  }
  if (path === '/api/run') {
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
      if (limit > 1000 && !liveReview) {
        liveReview = { owner, ticket: body.ticket }
        try {
          const vote = await learning.decide(d.sources[0], limit, body.region)
          if (vote?.failed) plotFailure = vote
          else body.plan.policy = vote
        } finally {
          liveReview = null
        }
      }
    }
    let draft = handles.get(body.draft)
    const wanted =
      !demo &&
      !draft &&
      body.glimmer === true &&
      !['figure', 'retrieval', 'handling'].includes(body.plan?.method)
    const unavailable = (reason, ms = 0, calls = []) => ({
      unavailable: true,
      verdict: 'unavailable',
      policy: policyVersion,
      reason,
      ms,
      calls,
    })
    if (plotFailure)
      draft = unavailable(plotFailure.reason, plotFailure.ms, [{ metrics: plotFailure.metrics }])
    if (wanted && !model.status().installed) draft = unavailable('not-installed')
    if (wanted && !draft) {
      const d = directive(body)
      if (
        d.plan.seconds >= 10 &&
        db.remaining() >= Math.min(60, d.plan.seconds) * 1000 &&
        !learning.busy() &&
        !model.status().busy &&
        !liveReview
      ) {
        const t = performance.now()
        try {
          liveReview = { owner, ticket: body.ticket }
          const status = learning.status()
          const routes =
            body.auto === true && !recall && !body.parent
              ? routesFor(d.question, d.sources, d.plan)
              : [d.plan.method]
          draft = await model.run('explore', d, {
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
          db.charge(Math.ceil(performance.now() - t))
        }
      } else draft = unavailable(learning.busy() || model.status().busy ? 'busy' : 'budget')
    }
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
  if (path === '/api/verify') return verify(pack(db.get(body.id)))
  if (!demo) {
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
      const run = db.get(body.id)
      requireThat(
        run && !run.imported && run.plan.method === 'discovery' && db.remaining() >= 10000,
        'Choose a local discovery with time left for qualification.',
      )
      const t = performance.now()
      try {
        await verify(pack(run))
        return db.knowledge.remember(body.id, await worker('qualify', run))
      } finally {
        db.charge(Math.ceil(performance.now() - t))
      }
    }
    if (path === '/api/catalog') return metered(() => searchCatalog(body.query))
    if (path === '/api/related') return db.knowledge.related(String(body.query || '').slice(0, 500))
    if (path === '/api/lesson') {
      if (body.action !== 'rollback') await verify(pack(db.get(body.id)))
      previews.clear()
      return db.knowledge.learn(body.id, body.action)
    }
    if (path === '/api/onboard') {
      writeFileSync(join(dir, 'onboarded'), '1')
      return { ok: true }
    }
    if (path === '/api/link') return metered(() => retrieve(body.url))
    if (path === '/api/import') {
      await verify(body)
      const r = body.record
      const imported = db.create({ ...r, parent: r.id }, owner, null, r)
      return { id: imported.id }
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
        await model.close()
        return { ok: true }
      }
      await learning.yieldPrefix()
      requireThat(!learning.busy(), 'Wait for the current local model operation.')
      if (['install', 'remove'].includes(body.action)) {
        if (body.action === 'remove') {
          await model.run('remove')
          handles.clear()
          previews.clear()
        } else {
          requireThat(db.remaining() > 0, 'Daily limit reached')
          model.run(body.action).catch(() => {})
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
        db.charge(Math.ceil(performance.now() - start))
      }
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
    "default-src 'self'; img-src 'self' blob: data:; media-src blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  try {
    requireThat(req.headers.host === new URL(origin).host, 'Use ' + origin)
    const url = new URL(req.url, origin)
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(await api(req, res, url)))
      return
    }
    if (url.pathname === '/covenant') {
      res.writeHead(308, { Location: '/covenant/' + url.search }).end()
      return
    }
    const name = ['/', '/covenant/'].includes(url.pathname)
      ? url.pathname + 'index.html'
      : url.pathname
    if (
      !/^\/[\w./-]+$/.test(name) ||
      name.includes('..') ||
      !types[extname(name)] ||
      !existsSync('web' + name)
    ) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[extname(name)])
    res.end(readFileSync('web' + name))
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        error: e.code ? 'Operation unavailable. Check local storage and setup.' : e.message,
      }),
    )
  }
})
if (process.argv.includes('--disable-memory')) {
  requireThat(!demo, 'Local archive only')
  db.rebuildMemory(true)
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
    setInterval(wake, 15000)
  })
