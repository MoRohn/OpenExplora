import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { infer } from '../../web/plans.js'
import { transfer } from '../../web/research-fixtures.js'
const out = process.argv[2],
  browser = await chromium.launch({ channel: 'chrome' })
const results = {}
async function exercise(name, cwd, port) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-studio-'))
  const url = 'http://127.0.0.1:' + port
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => console.error(e.message))
  await context.route('**/*', (r) =>
    r
      .request()
      .url()
      .startsWith(url + '/')
      ? r.continue()
      : r.abort(),
  )
  await context.tracing.start({ screenshots: true, snapshots: true })
  const service = spawn(process.execPath, ['server.mjs'], {
    cwd,
    env: { ...process.env, PORT: port, OE_DATA: dir },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const quit = once(service, 'exit')
  const api = async (path, body) => {
    const res = await fetch(
      url + '/api/' + path,
      body
        ? {
            method: 'POST',
            body: JSON.stringify(body),
            headers: { 'x-openexplora': '1', origin: url },
          }
        : {},
    )
    if (!res.ok) throw Error(await res.text())
    return res.json()
  }
  const click = (id) =>
    page
      .locator('[data-do="' + id + '"]')
      .first()
      .click()
  const snapshot = (what) => page.screenshot({ path: join(out, name + '-' + what + '.png') })
  const state = (results[name] = {})
  try {
    await Promise.race([
      once(service.stdout, 'data'),
      quit.then(() => {
        throw Error('Server unavailable')
      }),
    ])
    const info = await api('info')
    state.revision = info.revision
    const docs = transfer.sources.slice(1, 6),
      q = transfer.question
    for (const source of docs) {
      const question = 'Preserve this original for later review.',
        sources = [source]
      const { id } = await api('run', {
        question,
        sources,
        plan: { ...infer(question, sources), method: 'evidence' },
      })
      let done = false
      for (let j = 0; j < 100; j++) {
        if ((await api('runs/' + id)).pkg.record.status === 'complete') {
          done = true
          break
        }
        await wait(100)
      }
      assert.ok(done)
    }
    if (name === 'candidate' && info.model.installed) await api('learning', { action: 'enable' })
    await page.goto(url)
    await page.fill('#question', q)
    if (name === 'baseline') {
      await click('attach')
      await click('find')
      await page.fill('#terms', q)
      const hits = page.waitForResponse(url + '/api/related')
      const t = performance.now()
      await click('local-find')
      state.labels = (await (await hits).json()).map((x) => x.source.label)
      state.ms = performance.now() - t
      await snapshot('lookup')
      return
    }
    const search = async (id = 'archive-search') => {
      const p = page.waitForResponse(url + '/api/memory')
      const t = performance.now()
      await click(id)
      const res = await p
      if (!res.ok()) throw Error(await res.text())
      const data = await res.json()
      await page.locator('.archive-card').waitFor()
      ;(state.searches ??= []).push({
        ms: performance.now() - t,
        internal: data.ms,
        labels: data.items.map((x) => x.source.label),
        hit: data.hit,
        prefix: data.search.prefix,
      })
      return data
    }
    assert.equal((await search()).items.length, 5)
    await snapshot('lookup')
    await click('back')
    assert.equal((await search()).hit, true)
    if (info.model.installed) {
      await page.getByText('Experimental private memory', { exact: true }).click()
      await page.check('#allow-prefix')
      await click('build-prefix')
      for (let i = 0; i < 100; i++) {
        const { builds } = await api('memory', { action: 'status' })
        if (builds[0]?.state === 'trial') break
        if (i === 99) throw Error(JSON.stringify(builds))
        await wait(200)
      }
      await page.reload()
      await page.fill('#question', q)
      await search()
      assert.ok((await search('trial-search')).search.prefix)
      await page.check('#glimmer')
    }
    await page.locator('[name=depth][value=deep]').check()
    const p = page.waitForResponse(url + '/api/run', { timeout: 100000 })
    const t = performance.now()
    await click('run')
    const res = await p
    if (!res.ok()) throw Error(await res.text())
    const { id } = await res.json()
    let result
    for (let i = 0; i < 200; i++) {
      result = await api('runs/' + id)
      if (result.pkg.record.status === 'complete') break
      await wait(100)
    }
    const r = result.pkg.record
    state.review = {
      ms: performance.now() - t,
      status: r.status,
      model: r.model,
      mean: r.steps.at(-1)?.artifact.result?.current?.groups[0].mean,
      current: result.recall?.current,
    }
    assert.equal(state.review.mean, 3)
    assert.ok(state.review.current)
    state.verify = await api('verify', { id })
    if (info.model.installed) assert.ok(r.model?.output)
    await page.locator('.archive-card').waitFor()
    await snapshot('answer')
    await page.setViewportSize({ width: 390, height: 844 })
    state.overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await snapshot('phone')
    assert.equal(state.overflow, 0)
  } catch (e) {
    await snapshot('failed')
    console.error((await page.locator('body').innerText()).slice(-420))
    throw e
  } finally {
    service.kill('SIGTERM')
    await quit
    await context.tracing.stop({ path: join(out, name + '-trace.zip') })
    await context.close()
    rmSync(dir, { recursive: true, force: true })
  }
}
try {
  if (process.env.OPENEXPLORA_BASELINE)
    await exercise('baseline', process.env.OPENEXPLORA_BASELINE, 48588)
  await exercise('candidate', process.cwd(), 48589)
} finally {
  await browser.close()
  writeFileSync(join(out, 'studio.json'), JSON.stringify(results, null, 2))
}
