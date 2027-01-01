import test from 'node:test'
import assert from 'node:assert/strict'
import { primary } from '../engine/primary.mjs'
import { measure, recordURL } from '../web/measurements.js'
const q = 'cuba power demand forecasts halves february 2021'
const dates = Array.from({ length: 28 }, (_, i) => '2021-02-' + String(i + 1).padStart(2, '0'))
const channel = 'EmpresaElectricaDeLaHabana'
const text = (i, n = 1200) =>
  'Situación del SEN para el ' +
  (i + 1) +
  ' de febrero de 2021. Se estima para el horario de máxima demanda una disponibilidad de ' +
  n +
  ' MW con una demanda máxima de 2 000 MW, para un déficit de ' +
  (2000 - n) +
  ' MW. UNE-MINEM'
const post = (i, n = 1200, day = i, who = channel) =>
  '<div data-post="' +
  who +
  '/' +
  (250 + i + n) +
  '"><div class="tgme_widget_message_text js-message_text">' +
  text(day, n).replace('1200', '1&nbsp;200') +
  '</div><time datetime="' +
  dates[i] +
  'T15:05:00+00:00"></time></div>'
const table =
  'date,peak_available_mw,peak_demand_mw,peak_deficit_mw,source_url\n' +
  dates.map((d) => d + ',1100,2000,900,https://example.com/day').join('\n')
function lookup(html, noMirror = false) {
  return primary(q, {
    request: async (url) => {
      if (url.startsWith('https://t.me/s/'))
        return new Response(url.includes(channel) && !url.includes('before=') ? html : '')
      if (url.endsWith('.csv')) return new Response(table)
      const i = dates.findIndex((d) => url.includes(d.replaceAll('-', '/')))
      if (!i || noMirror) return new Response('', { status: 404 })
      return Response.json({
        bodyText: text(i, 1100),
        publishedAt: dates[i] + 'T15:05:00Z',
        originKind: 'official_telegram',
      })
    },
  })
}
test('retrieve dated bulletin from an issuer page when a mirror is missing and retain the competing transcription', async () => {
  const result = await lookup(post(0))
  const rows = JSON.parse(result.sources[0].text)
  assert.deepEqual(rows[0].slice(1), [1200, 2000, 800, 'bulletin', [1100, 2000, 900]])
  const trail = JSON.parse(result.sources[1].text)
  assert.equal(recordURL(trail[0][1]), 'https://t.me/s/' + channel + '/1450')
  assert.match(measure(q, result.sources).notes.join(' '), /28.*bulletin/i)
})
test('refuse to promote unrelated dates, spoofed channels and conflicting issuer messages', async () => {
  for (const html of [post(0, 1200, 1), post(0, 1200, 0, 'SomeoneElse')]) {
    const result = await lookup(html)
    assert.equal(JSON.parse(result.sources[0].text)[0][4], 'transcription')
  }
  await assert.rejects(lookup(post(0) + post(0, 1300)))
  assert.equal(recordURL('t.me/s/SomeoneElse/123'), undefined)
})
test('utility archive works without the JSON mirror', async () => {
  const data = await lookup(dates.map((_, i) => post(i)).join(''), true)
  assert.equal(data.checked, 28)
})
test('economic extract accepts reordered quoted headers, semicolon delimiters, BOM and embedded newlines', async () => {
  const run = (csv) =>
    primary('usa real weekly pay 2001 2013', { request: async () => new Response(csv) })
  const data = await run(
    '\ufeff"LES1252881600Q";"observation_date";"note"\r\n"243";"2001-04-01";"x;\n""ok"""\r\n"285";"2013-04-01";"ok"',
  )
  assert.deepEqual(JSON.parse(data.sources[0].text), [
    ['2001-04-01', 243],
    ['2013-04-01', 285],
  ])
  await assert.rejects(
    run('observation_date,LES1252881600Q,LES1252881600Q\n2001-01-01,30,32\n2013-01-01,40,42'),
  )
  await assert.rejects(run('observation_date,LES1252881600Q\n2001-01-01,30\n2013-01-01,40,42'))
})

const annual = 'compare annual pear harvest italy portugal 2000 2008'
function series({
  mismatch = false,
  missing = false,
  duplicate = false,
  restricted = false,
  noCSV = false,
  noColumns = false,
  wrongUnit = false,
  alternative = false,
} = {}) {
  const hosts = []
  const request = async (url, options) => {
    hosts.push(url)
    assert.equal(options.redirect, 'error')
    const u = new URL(url)
    if (u.hostname === 'api.worldbank.org') return new Response('', { status: 503 })
    const base = 'https://ourworldindata.org/grapher/'
    const name = 'Pear harvest'
    if (u.pathname === '/sitemap.xml')
      return new Response(
        '<urlset><loc>https://example.org/grapher/pear-harvest</loc><loc>' +
          base +
          'pear-harvest-per-person</loc><loc>' +
          base +
          'pear-harvest</loc>' +
          (alternative ? '<loc>' + base + 'annual-pear-harvest</loc>' : '') +
          '</urlset>',
      )
    if (u.hostname === 'api.ourworldindata.org') {
      if (u.pathname.endsWith('.metadata.json'))
        return Response.json({
          id: 14,
          name,
          unit: wrongUnit ? 'kg' : 'tonnes',
          nonRedistributable: restricted,
          dimensions: {
            entities: {
              values: [
                { id: 1, name: 'Italy', code: 'ITA' },
                { id: 3, name: 'Portugal', code: 'PRT' },
              ],
            },
          },
          origins: [{ producer: 'Agriculture Bureau', title: 'Crop survey' }],
        })
      if (noColumns) return new Response('', { status: 404 })
      return Response.json({
        values: [11, 14, 23, mismatch ? 123 : 22],
        years: [2000, 2008, 2000, 2008],
        entities: [1, 1, 3, 3],
      })
    }
    if (u.pathname.endsWith('.metadata.json')) {
      const title = u.pathname.includes('-person') ? 'Pear harvest per person' : name
      return Response.json({
        chart: {
          title,
          citation: 'Agriculture Bureau (2021)',
          originalChartUrl: url.split('.metadata')[0],
        },
        columns: {
          [name]: {
            unit: 'tonnes',
            titleShort: title,
            owidVariableId: 14,
            fullMetadata: 'https://api.ourworldindata.org/v1/indicators/14.metadata.json',
          },
        },
      })
    }
    if (noCSV) return new Response('', { status: 404 })
    return new Response(
      'Entity,Code,Year,"Pear harvest"\nItaly,ITA,2000,11\nItaly,ITA,2008,14\nPortugal,PRT,2000,23\n' +
        (missing ? '' : 'Portugal,PRT,2008,22\n') +
        (duplicate ? 'Italy,ITA,2000,11\n' : ''),
    )
  }
  return { request, hosts }
}
test('discover an unfamiliar annual series from metadata on catalog outage, cross-check rows and cite the producer', async () => {
  const options = series()
  const { sources } = await primary(annual, options)
  const r = measure(annual, sources)
  assert.match(r.answer, /Italy.*\+3.*Portugal.*-1.*tonnes/)
  assert.match(r.notes.join(' '), /Agriculture Bureau/)
  assert.match(r.notes.join(' '), /CSV.*JSON/)
  assert.ok(sources.every((s) => recordURL(s.locator)))
  assert.ok(options.hosts.every((u) => !u.includes('example.org') && !u.includes('portugal')))
  assert.ok(!JSON.stringify(sources).includes('https://'))
  const corrupted = structuredClone(sources)
  corrupted[0].text = corrupted[0].text.replace(',22,', ',99,')
  assert.throws(() => measure(annual, corrupted))
})
test('use a surviving format only with intact metadata, and disclose the one-format check', async () => {
  for (const opt of [{ noCSV: true }, { noColumns: true }]) {
    const { sources } = await primary(annual, series(opt))
    assert.match(measure(annual, sources).notes.join(' '), /only/i)
  }
})
test('reject mismatched representations, units, restricted reuse, repeated or incomplete periods and unsupported qualifiers', async () => {
  for (const opt of ['mismatch', 'wrongUnit', 'duplicate', 'missing', 'restricted'])
    await assert.rejects(primary(annual, series({ [opt]: true })), opt)
  await assert.rejects(primary('pear harvest organic italy portugal 2000 2008', series()))
})
test('verify formal variable names, percentage denominators and titles even when the index uses different wording', async () => {
  for (const [slug, short, formal, query, unit] of [
    [
      'pear-harvest',
      'Pear harvest',
      'Annual pear harvest at maturity',
      'pear harvest maturity',
      'tonnes',
    ],
    [
      'share-of-individuals-harvesting-pears',
      'Share of the population harvesting pears',
      'Individuals harvesting pears',
      'share people harvesting pears',
      '% of population',
    ],
    ['harvest-mix', 'Total harvest output', 'Harvest output - tonnes', 'harvest output', 'tonnes'],
  ]) {
    const options = series()
    const question = query + ' italy portugal 2000 2008'
    const result = await primary(question, {
      request: async (url, o) => {
        const res = await options.request(url, o)
        if (!res.ok) return res
        if (url.endsWith('sitemap.xml'))
          return new Response('<loc>https://ourworldindata.org/grapher/' + slug + '</loc>')
        if (url.endsWith('.metadata.json')) {
          const m = await res.json()
          if (m.chart) {
            m.chart.title = short.replace(/^Total /, '')
            m.columns = { [formal]: { ...m.columns['Pear harvest'], titleShort: short, unit } }
          } else Object.assign(m, { name: formal, unit })
          return Response.json(m)
        }
        return new Response((await res.text()).replace('Pear harvest', formal))
      },
    })
    const output = measure(question, result.sources)
    assert.match(output.answer, unit.startsWith('%') ? /percentage points/ : /tonnes/)
    assert.throws(() => measure(question + ' adults', result.sources))
  }
})
test('with no secondary file use bulletin references and enforce per-day hashes on replay', async () => {
  const { sources } = await primary(q, {
    request: async (url) =>
      url.includes(channel) && !url.includes('before=')
        ? new Response(dates.map((_, i) => post(i)).join(''))
        : new Response('', { status: 404 }),
  })
  assert.match(sources[0].locator, /t\.me/)
  sources[1].text = '[]'
  assert.throws(() => measure(q, sources))
})
test('use dated follow-up searches when a month index is truncated, and distinguish peak wording from morning readings', async () => {
  const short = post(0)
    .replace(
      'Situación del SEN para el',
      'Nota informativa. Estado del Sistema Eléctrico Nacional (SEN) –',
    )
    .replace('horario de máxima demanda', 'hora pico')
    .replace('UNE-MINEM', '')
  for (const peak of [true, false]) {
    const sources = (
      await primary(q, {
        request: async (url) => {
          if (url.includes(channel))
            return new Response(
              url.includes('q=1+')
                ? peak
                  ? short
                  : short.replace('hora pico', 'hora diurna')
                : url.includes('before=')
                  ? ''
                  : dates
                      .slice(1)
                      .map((_, i) => post(i + 1))
                      .join(''),
            )
          if (url.endsWith('.csv')) return new Response(table)
          return new Response('', { status: 404 })
        },
      })
    ).sources
    assert.equal(JSON.parse(sources[0].text)[0][4], peak ? 'bulletin' : 'transcription')
  }
})
test('accept only a metadata-declared CSV display label and reject two different qualifying IDs', async () => {
  for (const scenario of ['declared', 'wrong', 'ambiguous']) {
    const opts = series({ alternative: scenario === 'ambiguous' })
    const job = primary(annual, {
      request: async (url, o) => {
        const res = await opts.request(url, o)
        if (!res.ok) return res
        if (url.endsWith('.csv'))
          return new Response((await res.text()).replace('Pear harvest', 'Orchard produce'))
        if (url.endsWith('.metadata.json')) {
          const item = await res.json()
          if (item.chart && url.includes('/annual-')) {
            const col = item.columns['Pear harvest']
            col.owidVariableId = 15
            col.fullMetadata = col.fullMetadata.replace('14', '15')
          } else if (item.id) {
            if (url.includes('/15.')) item.id = 15
            item.display = { name: scenario === 'wrong' ? 'Other crop' : 'Orchard produce' }
          }
          return Response.json(item)
        }
        return res
      },
    })
    if (scenario === 'declared') assert.equal((await job).checked, 4)
    else await assert.rejects(job)
  }
})
test('a broken transcription schema does not erase complete utility coverage', async () => {
  const { sources } = await primary(q, {
    request: async (url) =>
      new Response(
        url.endsWith('.csv')
          ? 'date,peak\n2021-02-01,13'
          : url.includes(channel) && !url.includes('before=')
            ? dates.map((_, i) => post(i)).join('')
            : '',
      ),
  })
  assert.match(measure(q, sources).notes.join(' '), /no usable secondary table/i)
})

test('look through a moved producer file and expose differences even when both catalog formats agree', async () => {
  const base = 'https://files.ember-energy.org/public-downloads/'
  const initial = base + 'yearly_full_release_long_format.csv'
  const latest = base + 'generation/outputs/release_generation_yearly_global.csv'
  const moved = 'notice,new_url\n"New release, moved",'
  for (const opt of ['different', 'same', 'untrusted', 'duplicate', 'wrongUnit', 'unavailable']) {
    const opts = series()
    const fetched = []
    const { sources } = await primary(annual, {
      request: async (url, o) => {
        fetched.push(url)
        if (url === initial)
          return new Response(
            moved + (opt === 'untrusted' ? latest.replace('.org/', '.org.example/') : latest),
          )
        if (url === latest)
          return opt === 'unavailable'
            ? new Response('', { status: 503 })
            : new Response(
                'Area,ISO 3 code,Year,Area type,Electricity source,Harvest (' +
                  (opt === 'wrongUnit' ? 'kg' : 'tonnes') +
                  ')\n' +
                  'Italy,ITA,2000,Country or economy,Pear,11\nItaly,ITA,2008,Country or economy,Pear,' +
                  (opt === 'different' ? 9 : 14) +
                  '\nPortugal,PRT,2000,Country or economy,Pear,23\nPortugal,PRT,2008,Country or economy,Pear,22\n' +
                  (opt === 'duplicate' ? 'Italy,ITA,2000,Country or economy,Pear,12\n' : ''),
              )
        const res = await opts.request(url, o)
        if (url.endsWith('/14.metadata.json')) {
          const meta = await res.json()
          meta.origins = [
            { producer: 'Ember', urlDownload: initial, license: { name: 'CC BY 4.0' } },
          ]
          return Response.json({ ...meta, shortName: 'pear_harvest__tonnes', shortUnit: 'tonnes' })
        }
        return res
      },
    })
    const result = measure(annual, sources)
    assert.ok(!fetched.some((u) => u.includes('org.example')))
    if (opt === 'different' || opt === 'same') {
      assert.equal(sources.length, 3)
      assert.equal(recordURL(sources[2].locator), latest)
      if (opt === 'different') {
        assert.match(result.answer, /differ/i)
        assert.match(result.evidence.join(' '), /Italy.*-2.*tonnes/)
        assert.match(result.notes.join(' '), /direction/i)
      } else assert.match(result.notes.join(' '), /producer.*agree/i)
      sources[2].text = sources[2].text.replace('ITA', 'CHE')
      assert.throws(() => measure(annual, sources))
    } else {
      assert.equal(sources.length, 2)
      assert.match(result.notes.join(' '), /producer.*unchecked/i)
    }
  }
})
