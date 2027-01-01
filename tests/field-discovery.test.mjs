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

test('discover regional publishers via an issuer directory and retain the evidence chain', async () => {
  const who = 'eecav'
  const dir =
    '<div data-post="' +
    channel +
    '/765"><div class="tgme_widget_message_text">Canales informativos por provincias ' +
    [who, 'elecholguin', 'empresa_electrica', 'electrico1895', 'Impostor']
      .map((k) => '<a href="https://t.me/' + k + '">' + k + '</a>')
      .join(' ') +
    '</div><time datetime="2023-01-01T17:00:00Z"></time></div>'
  for (const spoof of [false, true]) {
    const requests = []
    const { sources } = await primary(q, {
      request: async (url) => {
        requests.push(url)
        if (url.includes('canales'))
          return new Response(spoof ? dir.replace(channel, 'Wrong') : dir)
        if (url.includes(channel))
          return new Response(
            dates
              .slice(1)
              .map((_, i) => post(i + 1))
              .join(''),
          )
        if (url.includes('/' + who + '?'))
          return new Response(
            post(0, 1200, 0, who).replace(
              'Se estima para el horario de máxima demanda',
              'Se espera para el pico',
            ),
          )
        return new Response('', { status: 404 })
      },
    })
    const refs = JSON.parse(sources[1].text)
    assert.ok(!requests.some((u) => u.includes('Impostor')))
    if (spoof) assert.equal(JSON.parse(sources[0].text)[0][4], 'missing')
    else {
      assert.equal(recordURL(refs[0][1]), 'https://t.me/s/' + who + '/1450')
      assert.equal(recordURL(refs[0][3]), 'https://t.me/s/' + channel + '/765')
      refs[0].pop()
      sources[1].text = JSON.stringify(refs)
      assert.throws(() => measure(q, sources))
    }
  }
})
test('report genuine gaps separately from contradictory arithmetic without averaging nulls', async () => {
  const run = (missing) =>
    primary(q, {
      request: async (url) =>
        url.includes(channel)
          ? new Response(
              dates
                .map((_, i) => (missing.includes(i) ? '' : post(i, i < 14 ? 1200 : 1100)))
                .join('')
                .replace('déficit de 800', 'déficit de 890'),
            )
          : new Response('', { status: 404 }),
    })
  const { sources } = await run([0, 15])
  const result = measure(q, sources)
  assert.match(result.answer, /observed/i)
  assert.match(result.answer, /-100 MW/)
  assert.match(result.notes.join(' '), /2021-02-01.*2021-02-16/)
  assert.match(result.evidence.join(' '), /printed gives -100 MW/)
  assert.equal(result.count, 26)
  await assert.rejects(run([0, 1, 2]))
})

test('keep a contradictory bulletin as evidence when only one version balances, regardless of order', async () => {
  const bad = post(0, 1100).replace('900 MW', '800 MW')
  for (const pair of [bad + post(0), post(0) + bad]) {
    const { sources } = await lookup(pair)
    const result = measure(q, sources)
    assert.equal(JSON.parse(sources[0].text)[0][1], 1200)
    assert.match(result.notes.join(' '), /competing bulletin.*1100/i)
    const refs = JSON.parse(sources[1].text)
    assert.ok(refs[0].includes('t.me/s/' + channel + '/1350'))
    refs[0][4] = 't.me/s/Unknown/1350'
    sources[1].text = JSON.stringify(refs)
    assert.throws(() => measure(q, sources))
  }
})
test('select a specific column by metadata across unfamiliar shapes without losing scope or units', async () => {
  for (const shape of [
    'wide',
    'jsonRows',
    'reordered',
    'ambiguous',
    'wrongId',
    'different',
    'wrongUnit',
    'mixed',
  ]) {
    const run = () =>
      primary(annual, {
        request: async (url, o) => {
          const res = await series().request(url, o)
          if (!res.ok) return res
          if (url.endsWith('sitemap.xml'))
            return new Response('<loc>https://ourworldindata.org/grapher/harvest-by-type</loc>')
          if (url.endsWith('.metadata.json')) {
            const m = await res.json()
            if (m.chart) {
              const pear = m.columns['Pear harvest']
              m.columns = {
                'Apple harvest': {
                  ...pear,
                  titleShort: 'Apple harvest',
                  owidVariableId: 13,
                  fullMetadata: pear.fullMetadata.replace('14', '13'),
                },
                ...m.columns,
              }
              if (shape === 'ambiguous') m.columns['Apple harvest'].titleShort = 'Pear harvest'
            } else m.display = { name: 'Pears' }
            return Response.json(m)
          }
          if (url.endsWith('.data.json')) {
            if (!['jsonRows', 'wrongId', 'mixed'].includes(shape)) return res
            const { values, years, entities } = await res.json()
            return Response.json({
              indicatorId: shape === 'wrongId' ? 18 : 14,
              records: values.map((value, i) =>
                i === 3 && shape === 'mixed'
                  ? { value, period: years[i], id: entities[i] }
                  : { value, year: years[i], entityId: entities[i] },
              ),
            })
          }
          return new Response(
            'Apples;ISO3;' +
              (shape === 'wrongUnit' ? 'Pears (kg)' : 'Pears') +
              ';Country;Year\n99;ITA;11;Italy;2000\n80;ITA;14;Italy;2008\n90;PRT;23;Portugal;2000\n90;PRT;' +
              (shape === 'different' ? 20 : 22) +
              ';Portugal;2008\n',
          )
        },
      })
    if (['wide', 'jsonRows', 'reordered'].includes(shape)) {
      const { sources } = await run()
      assert.match(measure(annual, sources).answer, /Italy.*\+3.*Portugal.*-1/)
      assert.match(sources[0].locator, /Pears/)
    } else await assert.rejects(run(), shape)
  }
})

test('accept display instructions and compatible unit spellings while rejecting conversions or scope changes', async () => {
  const prompt =
    'which country added more pear harvest italy portugal show each country both years absolute changes tonnes 2000 2008'
  const { sources } = await primary(prompt, series())
  assert.match(measure(prompt, sources).answer, /Italy.*\+3/)
  for (const variant of ['kg', 'tonnes capita', 'tonnes monthly', 'tonnes organic', 'percent']) {
    await assert.rejects(primary(prompt.replace('tonnes', variant), series()))
  }
})

test('distinguish comparative phrasing from an unsupported qualifier', async () => {
  const { sources } = await primary(annual, series())
  for (const suffix of [
    'saw greater increase',
    'experienced larger decline',
    'had smaller absolute change',
    'recorded biggest decrease',
  ]) {
    const result = measure(annual + ' ' + suffix, sources)
    assert.match(result.answer, /Italy.*\+3/)
  }
  for (const suffix of [
    'greater than median',
    'growth rate',
    'adult population',
    'per household',
  ]) {
    assert.throws(() => measure(annual + ' ' + suffix, sources))
  }
})

test('resolve generation verbs against publisher titles and name the larger absolute decline', async () => {
  const prompt =
    'much electricity italy portugal each generate wind power 2000 2008 twh country had larger absolute decline'
  const request = async (url, opts) => {
    const res = await series().request(url, opts)
    if (!res.ok) return res
    const data = (await res.text())
      .replaceAll('pear-harvest', 'electricity-by-source')
      .replaceAll('Pear harvest', 'Electricity generation from wind')
      .replaceAll('tonnes', 'terawatt-hours')
    return new Response(data)
  }
  const { sources } = await primary(prompt, { request })
  const r = JSON.parse(sources[0].text)
  r[1][3] = r[1][4] = 7
  sources[0].text = JSON.stringify(r)
  sources[0].locator = sources[0].locator.replace(' · entity', ' · field Wind · entity')
  assert.match(measure(prompt, sources).evidence.join(' '), /Italy had the larger decline by 3/)
  for (const extra of ['installed capacity', 'per household', 'offshore'])
    assert.throws(() => measure(prompt + ' ' + extra, sources))
})

test('preserve conflicting peer releases and exclude both when each balances', async () => {
  const run = () =>
    primary(q, {
      request: async (url) => {
        if (url.includes(channel))
          return new Response(
            dates
              .map((_, i) => post(i))
              .join('')
              .replaceAll('Se estima para el horario de máxima demanda', 'Para el pico se espera'),
          )
        if (url.includes('/elecholguin?'))
          return new Response(
            post(0, 1300, 0, 'elecholguin').replace('horario de máxima demanda', 'horario pico'),
          )
        return new Response('', { status: 404 })
      },
    })
  const { sources } = await run()
  assert.equal(JSON.parse(sources[0].text)[0][4], 'disputed')
  const result = measure(q, sources)
  assert.match(result.notes.join(' '), /both.*balance.*excluded/i)
  assert.match(result.answer, /0 MW for available/)
  const trail = JSON.parse(sources[1].text)
  trail[0].splice(4)
  sources[1].text = JSON.stringify(trail)
  assert.throws(() => measure(q, sources))
})

test('separate intercountry gap instructions from metrics and measure both absolute distances across a crossover', async () => {
  const prompt = annual + ' many tonnes each produce year gap between countries change'
  const { sources } = await primary(prompt, series())
  const rows = JSON.parse(sources[0].text)
  rows[1][3] = rows[1][4] = 27
  sources[0].text = JSON.stringify(rows)
  assert.match(measure(prompt, sources).evidence.join(' '), /gap.*12 → 5 tonnes.*-7 tonnes/i)
  for (const extra of ['wage gap', 'per hectare', 'seasonal'])
    assert.throws(() => measure(prompt + ' ' + extra, sources))
})

test('recover gaps in a truncated search by paging from a dated neighboring post without relying on index terms', async () => {
  const calls = []
  const { sources } = await primary(q, {
    request: async (url) => {
      calls.push(url)
      if (url.startsWith('https://t.me/s/' + channel + '?before=1452'))
        return new Response(post(0) + post(1))
      if (url.includes(channel) && !url.includes('before='))
        return new Response(
          dates
            .slice(2)
            .map((_, i) => post(i + 2))
            .join(''),
        )
      return new Response('', { status: 404 })
    },
  })
  assert.equal(JSON.parse(sources[0].text).filter((r) => r[4] === 'bulletin').length, 28)
  assert.equal(calls.filter((u) => u.includes('?before=')).length, 1)
})

test('a repeated peak section with a different forecast cannot silently override the first', async () => {
  const mixed = post(0).replace(
    'UNE-MINEM',
    'Se prevé para el pico una disponibilidad de 1300 MW con una demanda máxima de 2000 MW, para un déficit de 700 MW. UNE-MINEM',
  )
  await assert.rejects(lookup(mixed))
})

test('an alternate national heading requires a full peak triple on the trusted channel', async () => {
  const item = post(0)
    .replace('Situación del SEN', 'Actualización del Sistema Electroenergético Nacional')
    .replace('UNE-MINEM', '')
  const first = async (html) => JSON.parse((await lookup(html)).sources[0].text)[0][4]
  assert.equal(await first(item), 'bulletin')
  assert.equal(await first(item.replace('Nacional', 'Provincial')), 'transcription')
  assert.equal(await first(item.replace('déficit', 'afectación')), 'transcription')
})

test('a third active channel can fill a dated gap without exhausting the refinement budget', async () => {
  const order = [channel, 'elecholguin', 'electrico1895']
  const { sources } = await primary(q, {
    request: async (url) => {
      const c = order.find((k) => url.includes('/' + k + '?'))
      if (!c || url.includes('before=')) return new Response('', { status: 404 })
      if (c === order[2] && url.includes('?q=10+de+')) return new Response(post(9, 1200, 9, c))
      return new Response(dates.map((_, i) => (i === 9 ? '' : post(i, 1200, i, c))).join(''))
    },
  })
  assert.equal(JSON.parse(sources[0].text)[9][4], 'bulletin')
})
