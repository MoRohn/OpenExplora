// Local-only roundtrip using generated markers and three separate stores.
// Browser requests are allowlisted per context. No real user files are loaded.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { DatabaseSync } from 'node:sqlite'
import { routePlan } from '../../web/guide.js'
import { verify } from '../../engine/record.mjs'
const report = process.argv[2]
assert.ok(report, 'Specify a private report path')
const store = fs.mkdtempSync(join(tmpdir(), 'oe-privacy-'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function service(key, pub = false) {
  const dir = fs.mkdtempSync(store + '/' + key + '-'),
    port = 50000 + Math.floor(Math.random() * 8000),
    base = 'http://127.0.0.1:' + port
  const proc = spawn(process.execPath, ['server.mjs', ...(pub ? ['--public'] : [])], {
    env: { HOME: dir, PATH: '/usr/bin:/bin', OE_DATA: dir, PORT: String(port) },
  })
  const done = once(proc, 'exit')
  const log = fs.createWriteStream(dir + '/service.log')
  proc.stdout.pipe(log, { end: false })
  proc.stderr.pipe(log, { end: false })
  await Promise.race([
    once(proc.stdout, 'data'),
    done.then(() => {
      throw Error(dir)
    }),
  ])
  async function api(path, data) {
    let a = await fetch(base + '/api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { origin: base, 'X-OpenExplora': '1' },
      body: data ? JSON.stringify(data) : undefined,
    })
    let j = await a.json()
    assert(a.ok, JSON.stringify(j))
    return j
  }
  async function run(data) {
    let { id } = await api('run', data)
    for (let i = 0; i < 200; i++) {
      let { pkg } = await api('runs/' + id)
      if (pkg.record.status === 'complete') return pkg
      if (!['queued', 'waiting'].includes(pkg.record.status)) throw Error(pkg.record.reason)
      await wait(90)
    }
    throw Error('timeout')
  }
  const db = new DatabaseSync(dir + '/' + (pub ? 'public' : 'local') + '/archive.sqlite', {
    readOnly: true,
  })
  return {
    dir,
    base,
    api,
    run,
    db,
    close: async () => {
      db.close()
      proc.kill()
      await done
      log.end()
    },
  }
}

const services = []
const b = await chromium.launch({ channel: 'chrome' })
const a = { traces: {}, denied: [], foreign: [], requests: 0 }
const tokens = [
  'OriginKey112',
  'PrivateHeader471',
  'OCRLabel672',
  'CloneQuestion663',
  'DraftWithheld667',
  'SourceCredit927',
]
const page = async (server, key) => {
  const ctx = await b.newContext({ serviceWorkers: 'block' }),
    p = await ctx.newPage()
  p.setDefaultTimeout(6000)
  const log = (a.traces[key] = [])
  await ctx.route('**/*', async (r) => {
    const req = r.request(),
      url = req.url()
    if (!url.startsWith(server.base + '/')) {
      a.foreign.push(new URL(url).origin)
      return r.abort()
    }
    const bytes = req.postDataBuffer() || Buffer.from('')
    a.requests++
    if (key !== 'origin')
      for (const x of tokens)
        assert(![url, bytes.toString(), JSON.stringify(req.headers())].join('').includes(x))
    if (req.method() === 'POST') log.push([new URL(url).pathname, bytes.length])
    return r.continue()
  })
  return {
    p,
    ctx,
    click: (x) =>
      p
        .locator('[data-do="' + x + '"]:visible')
        .first()
        .click(),
  }
}
try {
  const start = async (...args) => {
    const v = await service(...args)
    services.push(v)
    return v
  }
  const s = await start('origin'),
    g = await start('guest', true),
    d = await start('destination')
  const question = 'Which value did OriginKey112 record?',
    sources = [
      {
        label: 'OCRLabel672',
        locator: 'SourceCredit927',
        kind: 'OCR transcription',
        text: 'PrivateHeader471 recorded a temperature of 21 C.',
      },
    ]
  const make = async (q, parent) =>
    (
      await s.run({
        question: q,
        sources,
        plan: routePlan(q, sources),
        parent,
        ticket: crypto.randomUUID(),
      })
    ).record.id
  const root = await make(question, null),
    fork = await make('CloneQuestion663 measurement?', root),
    child = await make('DraftWithheld667 original reading?', fork)
  tokens.push(root, fork, child)
  a.ancestors = 3
  const x = await page(s, 'origin')
  await x.p.goto(s.base + '/#run/' + child)
  await x.click('actions')
  await x.click('share')
  for (const id of ['share-question', 'share-body-0', 'share-credit-0'])
    assert.equal(await x.p.inputValue('#' + id), '')
  const prompt = 'What temperature was measured during the May reading?',
    text = 'The May observation recorded 19 C. PublicSample348.'
  await x.p.fill('#share-question', prompt)
  await x.p.fill('#share-body-0', text)
  await x.p.fill('#share-credit-0', 'OpenExplora sample, May')
  await x.click('preview-copy')
  await x.p.waitForFunction(() =>
    document.querySelector('#message')?.textContent.includes('permission'),
  )
  a.denied.push('rights')
  await x.p.check('#rights-0')
  await x.click('preview-copy')
  const preview = await x.p.locator('#outgoing').textContent()
  await x.click('copyfile')
  await x.p.waitForFunction(() =>
    document.querySelector('#message')?.textContent.includes('Confirm'),
  )
  a.denied.push('review')
  await x.p.check('#clear-copy')
  const [file] = await Promise.all([x.p.waitForEvent('download'), x.click('copyfile')])
  const reviewed = fs.readFileSync(await file.path(), 'utf8')
  assert.equal(reviewed, preview)
  assert.deepEqual(JSON.parse(reviewed), {
    question: prompt,
    sources: [{ label: 'Source 1', text, locator: 'OpenExplora sample, May', kind: 'Text' }],
  })
  const guest = await page(g, 'guest')
  await guest.p.goto(g.base)
  await guest.click('attach')
  const [picker] = await Promise.all([guest.p.waitForEvent('filechooser'), guest.click('shared')])
  await picker.setFiles(await file.path())
  await guest.click('preview')
  await guest.p.waitForSelector('#consent')
  assert.equal(a.traces.guest.length, 0)
  const consent = JSON.parse(await guest.p.locator('dialog pre').textContent())
  await guest.p.check('#consent')
  const [req] = await Promise.all([
    guest.p.waitForRequest((r) => r.url().endsWith('/api/run')),
    guest.click('publish-confirm'),
  ])
  assert.deepEqual(req.postDataJSON(), consent)
  await guest.p.waitForSelector('.story')
  const id = (await (await req.response()).json()).id
  const { pkg } = await g.api('runs/' + id)
  verify(pkg)
  assert.equal(pkg.record.parent, null)
  assert(!pkg.record.imported && !pkg.record.model && !pkg.record.lineage && !pkg.record.assembly)
  const anon = await page(g, 'anonymous')
  await anon.p.goto(g.base + '/#run/' + id)
  await anon.p.waitForSelector('.story')
  await anon.click('outputs')
  const [dl] = await Promise.all([anon.p.waitForEvent('download'), anon.click('export')])
  assert.deepEqual(JSON.parse(fs.readFileSync(await dl.path())), pkg)
  const md = await page(d, 'destination')
  await md.p.goto(d.base)
  const [select] = await Promise.all([md.p.waitForEvent('filechooser'), md.click('import')])
  await select.setFiles(await dl.path())
  await md.p.waitForSelector('.story')
  const imported = md.p.url().split('/').at(-1)
  assert.equal((await d.api('runs/' + imported)).pkg.record.imported.id, id)
  await md.click('fork')
  await md.click('run')
  await md.p.waitForSelector('.story')
  const next = md.p.url().split('/').at(-1)
  assert.equal((await d.api('runs/' + next)).pkg.record.parent, imported)
  a.states = d.db
    .prepare('select state from dispositions')
    .all()
    .map((x) => x.state)
  assert.deepEqual(a.states, ['excluded', 'excluded'])
  assert.equal(d.db.prepare('select count(*) n from windows').get().n, 0)
  assert.equal((await g.api('runs')).length, 1)
  for (const store of [d, g])
    for (const f of fs.readdirSync(store.dir, { recursive: true })) {
      const path = store.dir + '/' + f
      if (!fs.statSync(path).isFile()) continue
      const bytes = fs.readFileSync(path)
      for (const t of tokens) assert(!bytes.includes(t), f)
    }
  assert.deepEqual(a.foreign, [])
  a.pass = true
} finally {
  await b.close()
  for (const v of services) await v.close()
  fs.rmSync(store, { recursive: true, force: true })
  fs.writeFileSync(report, JSON.stringify(a, null, 2) + '\n', { mode: 0o600 })
}
