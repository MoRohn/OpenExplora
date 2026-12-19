// Target an isolated copy. No installed service or owner profile is used.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
const [root, out, uat] = process.argv.slice(2).map((x) => resolve(x))
const load = (s) => import(pathToFileURL(join(root, s)))
const { fieldStudies } = await load('web/field-studies.js')
const { routePlan } = await load('web/guide.js')
const { queue } = await load('engine/queue.mjs')
const dir = mkdtempSync(join(tmpdir(), 'oe-regress-'))
const log = {}
mkdirSync(out, { recursive: true })
const procs = []
async function start(folder) {
  const p = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { HOME: dir, OE_DATA: folder, PORT: '0' },
  })
  const entry = { p, end: once(p, 'exit') }
  procs.push(entry)
  let errors = ''
  p.stderr.on('data', (b) => (errors += b))
  const ready = await Promise.race([
    once(p.stdout, 'data').then(() => true),
    entry.end.then(() => false),
    sleep(3500, false),
  ])
  return { ready, errors: errors.split('\n').filter((x) => x.startsWith('Error:'))[0] }
}
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const store = join(dir, 'exclusive')
  assert.ok((await start(store)).ready)
  log.secondWriter = await start(store)
  const future = join(dir, 'future')
  mkdirSync(join(future, 'local'), { recursive: true })
  const db = new DatabaseSync(join(future, 'local/archive.sqlite'))
  db.exec('PRAGMA user_version=900')
  db.close()
  log.future = await start(future)
  const pub = join(dir, 'demo')
  mkdirSync(pub)
  log.examples = []
  for (const x of fieldStudies) {
    const folder = join(pub, String(log.examples.length))
    mkdirSync(folder)
    const q = queue(folder, 'fixture', true)
    const plan = routePlan(x.question, x.sources)
    try {
      const { id } = q.create({ ...x, plan, consent: true }, crypto.randomUUID())
      while (await q.tick()) {}
      const r = q.get(id)
      log.examples.push(r.status === 'complete' ? 'complete' : r.error || r.status)
    } catch (e) {
      log.examples.push(e.message)
    } finally {
      q.close()
    }
  }
  log.classifier = routePlan(
    'Compare one nearest neighbor using two vs all features.',
    ['irisTrain', 'irisTest'].map((k) => ({
      text: readFileSync(join(uat, 'review/inputs', k + '.csv'), 'utf8'),
    })),
  ).method
  const port = 48000 + Math.floor(Math.random() * 1700)
  const app = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { HOME: dir, OE_DATA: join(dir, 'ui'), PORT: String(port) },
  })
  procs.push({ p: app, end: once(app, 'exit') })
  await once(app.stdout, 'data')
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.goto('http://127.0.0.1:' + port)
  await page.fill('#question', 'unsaved private draft')
  if (await page.locator('[data-do="save-draft"]').count())
    await page.click('[data-do="save-draft"]')
  await page.reload()
  log.restored = await page.inputValue('#question')
  log.restoreOffered = await page.locator('[data-do="recover-draft"]').count()
  if (log.restoreOffered) {
    await page.click('[data-do="recover-draft"]')
    log.restored = await page.inputValue('#question')
    await page.click('[data-do="discard-draft"]')
    await page.reload()
    await page.waitForSelector('#question')
    log.discarded = (await page.locator('[data-do="recover-draft"]').count()) === 0
  }
  await page.screenshot({ path: join(out, 'draft.png') })
  log.intake = {}
  for (const name of ['dense.pdf', '13.pdf', 'log.xlsx', 'temp.xlsx', 'bad.xlsx', '30001.txt']) {
    const bytes = readFileSync(join(uat, 'review/fixtures', name)).toString('base64')
    log.intake[name] = await page.evaluate(
      async ({ bytes, name }) => {
        const { extract } = await import('/intake.js')
        const s = { text: '' }
        try {
          await extract(new File([Uint8Array.from(atob(bytes), (v) => v.charCodeAt(0))], name), s)
        } catch (e) {
          s.error = e.message
        }
        return {
          sheets: s.sheets,
          locator: s.locator,
          error: s.error,
          n: s.text.length,
          sample: s.text.slice(0, 96),
          tail: s.text.slice(-100),
        }
      },
      { bytes, name },
    )
  }
} finally {
  await browser.close()
  for (const { p, end } of procs) {
    if (p.exitCode === null) p.kill()
    await end
  }
  writeFileSync(join(out, 'repro.json'), JSON.stringify(log, null, 2))
  rmSync(dir, { recursive: true, force: true })
}
