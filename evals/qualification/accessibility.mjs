// Run from the project root with a private output directory. Disposable loopback data only.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
const out = process.argv[2]
assert(out, 'Provide a private report directory')
mkdirSync(out, { recursive: true, mode: 0o700 })
const matrix = [
  ['quick', chromium, 320, 'focused'],
  ['deep', chromium, 390, 'deep'],
  ['demo', chromium, 768, 'seoul'],
  ['desktop', chromium, 1280, 'deep'],
  ['firefox', firefox, 720, 'focused'],
  ['webkit', webkit, 375, 'deep'],
  ['local', chromium, 1280, 'deep'],
  ['local-small', webkit, 390, 'focused'],
]
for (const name of process.argv.slice(3))
  assert(
    matrix.some((row) => row[0] === name),
    'Unknown case ' + name,
  )
for (const [key, engine, width, depth] of matrix) {
  if (process.argv[3] && !process.argv.slice(3).includes(key)) continue
  const local = key.startsWith('local')
  const home = mkdtempSync(join(tmpdir(), 'oe-access-')),
    port = 51000 + Math.floor(Math.random() * 7000),
    base = 'http://127.0.0.1:' + port
  const spawnService = () =>
    spawn(process.execPath, ['server.mjs', ...(local ? [] : ['--public'])], {
      env: { PORT: String(port), HOME: home, OE_DATA: join(home, 'data'), PATH: '/usr/bin:/bin' },
    })
  let s, b
  const run = { key, width, depth, screens: [], requests: [], errors: [], fail: [] }
  const start = async () => {
    s = spawnService()
    await Promise.race([
      once(s.stdout, 'data'),
      once(s, 'exit').then(() => {
        throw Error('Service stopped')
      }),
    ])
  }
  const stop = async () => {
    if (s?.exitCode === null && s.signalCode === null) {
      const end = once(s, 'exit')
      s.kill()
      await end
    }
  }
  const check = (x, name) => {
    if (!x) run.fail.push(name)
  }
  try {
    await start()
    b = await engine.launch(engine === chromium && !process.env.CI ? { channel: 'chrome' } : {})
    run.browser = b.version()
    const touch = width <= 390
    const ctx = await b.newContext({
      viewport: { width, height: width === 720 ? 420 : 802 },
      reducedMotion: 'reduce',
      hasTouch: touch,
      serviceWorkers: 'block',
    })
    const p = await ctx.newPage()
    p.setDefaultTimeout(6500)
    p.on('pageerror', (e) => run.errors.push(e.message))
    await ctx.route('**/*', (route) => {
      const req = route.request()
      if (!req.url().startsWith(base + '/')) {
        run.errors.push('Foreign request')
        return route.abort()
      }
      if (req.method() === 'POST') run.requests.push(new URL(req.url()).pathname)
      return route.continue()
    })
    const find = (id) => p.locator('[data-do="' + id + '"]:visible').first()
    const click = async (el) => {
      if (typeof el === 'string') el = find(el)
      await (touch ? el.tap() : el.click())
    }
    const focus = async (sel) => p.evaluate((sel) => document.activeElement.matches(sel), sel)
    async function scan(name) {
      const data = await p.evaluate(() => {
        const active = document.activeElement
        const page = document.querySelector('dialog[open]') || document.querySelector('main')
        const css = getComputedStyle(page)
        return {
          overflow: Math.max(
            document.documentElement.scrollWidth - innerWidth,
            page.tagName === 'DIALOG' ? page.scrollWidth - page.clientWidth : 0,
          ),
          active: active.id || active.dataset.do || active.tagName,
          title: document.title,
          motion: css.animationName,
          headings: [...page.querySelectorAll('h1,h2,h3')]
            .slice(0, 4)
            .map((h) => h.innerText.slice(0, 50)),
        }
      })
      const a = await new AxeBuilder({ page: p })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      const issues = a.violations.map((v) => [
        v.id,
        v.impact,
        v.nodes.slice(0, 4).map((n) => n.target),
      ])
      run.screens.push({ name, ...data, issues })
      check(data.overflow <= 1, name + ' overflow ' + data.overflow)
      check(!issues.length, name + ' axe ' + issues.map((x) => x[0]))
    }
    await p.addInitScript(() => {
      const updates = []
      window.observedProgress = updates
      new MutationObserver(() => {
        const label = document.querySelector('#run-status')?.textContent
        if (label && label !== updates.at(-1)) updates.push(label)
      }).observe(document, { subtree: true, childList: true })
    })
    await p.goto(base)
    await p.waitForSelector('#question')
    await scan('home')
    if (engine === chromium) {
      await p.keyboard.press('Tab')
      check(await focus('.skip:focus-visible'), 'visible skip')
      await p.keyboard.press('Enter')
      check(await focus('main'), 'skip target')
    }
    await click('explore')
    await p.waitForSelector('#field-error')
    check(await focus('#question[aria-invalid=true]'), 'missing question')
    await p.fill('#question', 'Example')
    check((await p.locator('#field-error').count()) === 0, 'error cleared')
    await p.fill('#question', '')
    if (key === 'quick') {
      await p.emulateMedia({ forcedColors: 'active' })
      await scan('high contrast')
      await p.emulateMedia({ forcedColors: 'none' })
      // Exercise the question-only preview without sending queries off device.
      const providers = /^https:\/\/(api\.openalex\.org\/works|en\.wikipedia\.org\/w\/api\.php)\?/
      const queries = []
      await p.route(providers, (route) => {
        const url = new URL(route.request().url())
        queries.push(url.searchParams.get('search') || url.searchParams.get('gsrsearch'))
        return route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json:
            url.hostname === 'api.openalex.org'
              ? { results: [] }
              : {
                  query: {
                    pages: [
                      {
                        title: 'Energy storage',
                        lastrevid: 123,
                        extract:
                          'Clean energy storage costs depend on the duration of storage and how frequently the system is used.',
                      },
                    ],
                  },
                },
        })
      })
      await p.fill(
        '#question',
        'Can we achieve virtually unlimited, physically, affordable clean energy?',
      )
      await click('explore')
      await p.locator('[name=depth][value=focused]').press('Space')
      await scan('question alone')
      assert.equal(queries.length, 0)
      await p.clock.install()
      await click('preview')
      await p.waitForSelector('#search-progress progress[value="1"]')
      await scan('research progress')
      await p.keyboard.press('Escape')
      await p.clock.fastForward(30000)
      assert.equal(queries.length, 2)
      assert.equal(await p.locator('#consent').count(), 0)
      await click('preview')
      for (let step = 1; step <= 7; step++) {
        await p.waitForSelector('#search-progress progress[value="' + step + '"]')
        assert.equal(await p.locator('#consent').count(), 0)
        await p.clock.fastForward(20000)
      }
      await p.waitForSelector('#consent')
      assert(queries.includes('unlimited affordable clean energy'))
      assert.equal(await p.locator('#consent').isChecked(), false)
      await click(p.locator('.public-summary summary'))
      assert.match(await p.locator('.public-summary').innerText(), /storage costs/)
      await scan('retrieved extracts')
      await p.keyboard.press('Escape')
      assert(!run.requests.includes('/api/run'))
      await p.unroute(providers)
      await click('back')
      const outage = /^https:\/\/(api\.openalex\.org|en\.wikipedia\.org|www\.ebi\.ac\.uk)\//
      const attempts = []
      await p.route(outage, (route) => {
        attempts.push(new URL(route.request().url()).hostname)
        return route.abort('internetdisconnected')
      })
      await p.fill('#question', 'Do urban trees lower summer temperatures?')
      await click('explore')
      await p.locator('[name=depth][value=deep]').press('Space')
      await click('preview')
      await p.waitForSelector('#search-progress progress[value="1"]')
      await p.clock.fastForward(2200)
      await p.waitForSelector('#consent')
      assert.equal(attempts.length, 6)
      assert.equal(new Set(attempts).size, 3)
      assert.match(
        await p.locator('.public-summary').innerText(),
        /Track .*summer temperatures.*urban trees/,
      )
      assert.equal(await p.locator('#consent').isChecked(), false)
      assert(!run.requests.includes('/api/run'))
      await scan('automatic recovery')
      await p.keyboard.press('Escape')
      await p.unroute(outage)
      await click('back')
      await p.fill('#question', '')
    }
    await click('all')
    await p.locator('.example-browser').evaluate((el) => (el.scrollTop = el.scrollHeight))
    await scan('examples')
    check(
      await find('close').evaluate((el) => {
        const r = el.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight
      }),
      'close visible',
    )
    await p.keyboard.press('Escape')
    check(await focus('[data-do=all]'), 'examples restore')
    await click('help')
    await scan('help')
    await click('close')
    if (depth === 'seoul') {
      await click(p.locator('.demo-link').first())
      await click('demo-compare')
      await scan('demo')
      await click('field')
    } else {
      await click(p.locator('.examples button').nth(1))
      if (await find('explore').count()) await click('explore')
      await p.locator('[name=depth][value=' + depth + ']').press('Space')
    }
    const review = depth === 'seoul' ? 'field-accept' : local ? 'run' : 'preview'
    await scan('plan')
    const input = p.locator(depth === 'seoul' ? '#hour-question' : '#directive')
    const original = await input.inputValue()
    await input.fill('')
    await click(review)
    await p.waitForSelector('#field-error')
    check(await input.evaluate((el) => el.matches(':focus[aria-invalid=true]')), 'plan field error')
    await input.fill(original)
    check((await p.locator('#field-error').count()) === 0, 'plan error cleared')
    let payload
    if (local) {
      assert.equal(await p.locator('#consent').count(), 0)
      assert.equal(await p.locator('[name=depth][value=ongoing]').count(), 1)
    } else {
      await click(review)
      await scan('preview')
      assert.equal(await p.locator('.public-summary strong').innerText(), original)
      assert.match(await p.locator('#publication-notice').innerText(), /public and searchable.*90 days.*copies/)
      await click(p.locator('dialog details summary').last())
      await scan('outgoing')
      await click(p.locator('dialog details summary').last())
      await click('publish-confirm')
      await p.waitForFunction(() => document.querySelector('#message')?.textContent)
      check(await focus('#consent'), 'consent focus')
      await scan('denied')
      await p.keyboard.press('Escape')
      check(await focus('[data-do=' + review + ']'), 'review restore')
      check(!run.requests.includes('/api/run'), 'premature publication')
      await click(review)
      await click(p.locator('#consent'))
      payload = JSON.parse(await p.locator('dialog pre').first().textContent())
      if (key === 'desktop') {
        // Inject a queue denial at the client boundary. No submission reaches the server here.
        await p.route(
          '**/api/run',
          (route) =>
            route.fulfill({
              status: 503,
              headers: { 'Retry-After': '60' },
              json: { error: 'Busy' },
            }),
          { times: 1 },
        )
        await click('publish-confirm')
        await p.waitForFunction(() =>
          document.querySelector('#message')?.textContent.includes('one minute'),
        )
        assert.equal(await p.locator('#consent').isChecked(), true)
        assert.equal((await (await ctx.request.get(base + '/api/runs')).json()).length, 0)
        check(await focus('#message'), 'queue denial focus')
        await scan('queue denied')
      }
    }
    // Hold the second polling response during inspection of the real queued screen.
    // Release it even if the assertion fails. No server record or status is fabricated.
    const pollGate = Promise.withResolvers()
    if (key === 'desktop') {
      let polls = 0
      await p.route(base + '/api/runs/*', async (route) => {
        if (++polls === 2) await pollGate.promise
        await route.continue()
      })
    }
    const started = Date.now()
    const [req] = await Promise.all([
      p.waitForRequest((r) => r.url() === base + '/api/run'),
      click(local ? 'run' : 'publish-confirm'),
    ])
    if (local) {
      payload = req.postDataJSON()
      assert.equal(payload.consent, false)
    } else {
      assert.deepEqual(req.postDataJSON(), payload)
      assert.equal(req.postDataBuffer().toString(), JSON.stringify(payload))
    }
    if (key === 'desktop') {
      try {
        await p.waitForSelector('progress')
        assert(await focus('main h1'))
        assert.match(await p.locator('#run-status').textContent(), /queued|waiting/)
        await scan('progress')
      } finally {
        pollGate.resolve()
      }
    }
    await p.waitForSelector('.story', { timeout: 15000 })
    run.elapsed = Date.now() - started
    run.progress = await p.evaluate(() => window.observedProgress)
    check(run.progress.at(-1)?.startsWith('Exploration complete.'), 'completion announcement')
    check(await focus('main h1'), 'result focus')
    const url = p.url()
    const pkg = (await (await ctx.request.get(base + '/api/runs/' + url.split('/').at(-1))).json())
      .pkg
    assert.equal(pkg.record.status, 'complete')
    run.revision = pkg.record.revision
    assert.equal(pkg.record.visibility, local ? 'local' : 'public')
    assert.equal(pkg.record.plan.seconds, depth === 'focused' ? 30 : local ? 90 : 60)
    assert.equal(await p.locator('.story h1').innerText(), pkg.story.title)
    if (depth === 'focused') assert(!pkg.challenge)
    if (depth === 'deep') {
      const deltas = payload.sources[0].text
        .trim()
        .split('\n')
        .slice(1)
        .map((row) => {
          const [, bare, coated] = row.split(',')
          return Number(coated) - Number(bare)
        })
      assert.equal(deltas.length, 8)
      const total = deltas.reduce((sum, n) => sum + n, 0)
      const tests = deltas.flatMap((n, i) =>
        deltas.slice(i + 1).map((other) => (total - n - other) / 6),
      )
      const changed = tests.filter((v) => Math.sign(v) !== Math.sign(total)).length
      const summary = changed + ' of ' + tests.length + ' double omissions'
      assert(pkg.challenge.summary.startsWith(summary))
      assert((await p.locator('.story').innerText()).includes(summary))
      assert.deepEqual(
        pkg.challenge.rows.map((row) => row.value),
        [total / 8, Math.min(...tests), Math.max(...tests)],
      )
      run.checkedOmissions = tests.length
    }
    await scan('result')
    assert.match(await p.locator('#run-status').textContent(), /Exploration complete/)
    if (engine === chromium) {
      const extra = await p.addStyleTag({
        content:
          '* { line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important } p { margin-bottom:2em!important }',
      })
      await scan('expanded spacing')
      await extra.evaluate((el) => el.remove())
    }
    const link = p.locator('[data-evidence]:visible').first()
    await click(link)
    await scan('evidence')
    const region = p.locator('dialog pre[role=region][tabindex="0"]').first()
    await region.focus()
    if (await region.evaluate((el) => el.scrollHeight > el.clientHeight)) {
      await p.keyboard.press('PageDown')
      await p.waitForFunction(() => document.querySelector('dialog pre').scrollTop > 0)
      run.keyboardScroll = true
    }
    await p.keyboard.press('Escape')
    check(await focus('[data-evidence]'), 'evidence restore')
    await click('verify')
    await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('Verified'))
    await click('replay')
    check(await focus('[data-do=next]'), 'replay focus')
    for (let i = 0; i < pkg.record.steps.length; i++) {
      check(
        (await p.locator('#run-status').textContent()).startsWith('Step ' + (i + 1) + ' of '),
        'replay announcement',
      )
      await p.keyboard.press('Enter')
    }
    await p.waitForSelector('.story')
    check(await focus('main h1'), 'replay completion')
    await click('outputs')
    await scan('outputs')
    const [file] = await Promise.all([
      p.waitForEvent('download', { timeout: 15000 }),
      click(p.locator('dialog [data-do=html]')),
    ])
    const html = readFileSync(await file.path(), 'utf8')
    assert(html.includes(pkg.record.id))
    await p.keyboard.press('Escape')
    await stop()
    await start()
    await p.reload()
    await p.waitForSelector('.story')
    assert.equal(await p.locator('.story h1').innerText(), pkg.story.title)
    assert.equal((await (await ctx.request.get(base + '/api/runs')).json()).length, 1)
    assert.equal(run.requests.filter((p) => p === '/api/run').length, 1)
    run.recovered = true
    await p.goto('about:blank')
    await p.setContent(html)
    await scan('offline')
    const offlineLink = p.locator('a[data-evidence]:visible').first()
    await click(offlineLink)
    await p.waitForFunction(() => document.querySelector('.source:target'))
    assert.equal(await p.locator('.source:target pre[tabindex="0"]').count(), 1)
    if (engine === chromium) {
      await p.emulateMedia({ media: 'print' })
      const pdf = await p.pdf({ format: 'A4' })
      assert(pdf.length > 5000)
      run.printBytes = pdf.length
    }
  } catch (e) {
    run.errors.push(e.stack.slice(0, 700))
  } finally {
    await b?.close()
    await stop()
    rmSync(home, { recursive: true, force: true })
    run.pass = !run.fail.length && !run.errors.length && run.recovered === true
    writeFileSync(resolve(out, key + '.json'), JSON.stringify(run, null, 2) + '\n', { mode: 0o600 })
    console.log(key, run.pass, run.fail, run.errors)
    if (!run.pass) process.exitCode = 1
  }
}
