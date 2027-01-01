import { regionalChannels, utilityDirectory } from '../web/measurements.js'
// A record iterator keeps memory proportional to one row. Do not guess column
// positions after a format change or tolerate ambiguous headers.
function valid(ok) {
  if (!ok) throw Error('Invalid publisher table')
}
function* delimited(text, delimiter) {
  let fields = [],
    value = '',
    quoted = false,
    closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c !== '"') value += c
      else if (text[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === delimiter || c === '\n' || c === '\r') {
      fields.push(value.trim())
      valid(fields.length <= 128)
      if (c !== delimiter) {
        if (fields.length > 1 || fields[0]) yield fields
        fields = []
        if (c === '\r' && text[i + 1] === '\n') i++
      }
      value = ''
      closed = false
    } else if (c === '"') {
      valid(!value && !closed)
      quoted = true
    } else {
      valid(!closed)
      value += c
    }
    valid(value.length <= 65536)
  }
  valid(!quoted)
}
export function table(input, required = []) {
  const text = input.replace(/^\uFEFF/, '')
  const sep = text.match(/^(?:"(?:[^"]|"")*"|[^",;\t\r\n]+)([,;\t])/u)?.[1]
  valid(sep)
  const rows = delimited(text, sep)
  const header = rows.next().value
  valid(
    header?.length &&
      header.every(Boolean) &&
      new Set(header).size === header.length &&
      required.every((k) => header.includes(k)),
  )
  function* records() {
    let n = 0
    for (const row of rows) {
      valid(row.length === header.length && ++n <= 150000)
      yield Object.fromEntries(header.map((k, i) => [k, row[i]]))
    }
  }
  return { header, records: records() }
}

// Telegram's public channel archive contains unrelated local notices. A post
// must identify the issuing channel, the national report and its local date.
export const channels = [
  utilityDirectory,
  'elecholguin',
  'electrico1895',
  'empresa_electrica',
  'informateessp',
]
const months =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(
    ' ',
  )
const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Havana',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
function plain(s) {
  return s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]{1,1200}>/g, '')
    .replace(/&(?:nbsp|#160|#x[aA]0);/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}
export function forecastFields(text, stamp, onChannel = false) {
  const issued = Date.parse(stamp)
  if (!Number.isFinite(issued) || !/(?:Z|[+-]\d\d:\d\d)$/.test(stamp)) return
  const norm = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ')
  const header = norm
    .slice(0, 280)
    .match(
      /(?:situacion del sen para el |actualizacion del sistema electroenergetico nacional para el |estado del sistema electrico nacional \(sen\) [–-] )(\d\d?) de ([a-z]+) de(?:l)? (\d{4})\b/,
    )
  if (
    !header ||
    (!(
      onChannel &&
      (norm.slice(0, 100).includes('nota informativa') ||
        header[0].startsWith('actualizacion del sistema electroenergetico nacional '))
    ) &&
      !/une\s*[-–]\s*minem|union electrica \(une\)/.test(norm))
  )
    return
  const date = localDate.format(issued)
  if (
    date !==
    [
      header[3],
      String(months.indexOf(header[2]) + 1).padStart(2, '0'),
      header[1].padStart(2, '0'),
    ].join('-')
  )
    return
  const peak =
    /\b(?:horario de maxima demanda|horario pico|hora pico|se (?:preve|espera|estima) para el pico(?: nocturno)?|para el pico(?: nocturno)? se (?:preve|espera|estima|pronostica))\b/g
  const versions = new Map()
  for (const section of norm.split(peak).slice(1)) {
    const match = section
      .slice(0, 650)
      .match(
        /disponibilidad\D{1,28}(\d{1,2} ?\d{3}|\d{1,3})\s*mw.{0,32}?demanda\D{1,24}(\d{1,2} ?\d{3}|\d{1,3})\s*mw.{0,32}?deficit\D{1,24}(\d{1,2} ?\d{3}|\d{1,3})\s*mw/,
      )
    if (!match) continue
    const triple = match.slice(1).map((n) => Number(n.replace(' ', '')))
    versions.set(triple.join(), triple)
  }
  const [values, second] = versions.values()
  if (!values || (second && !onChannel)) return
  valid(versions.size <= 2)
  return second ? { date, values, second } : { date, values }
}
export async function utilityPosts(io, year, month) {
  const byDate = new Map()
  const period = months[month - 1] + '+' + year
  const hits = new Map()
  const anchors = new Map()
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate()
  let stopped = false
  async function page(channel, query, directory, before) {
    const base = 't.me/s/' + channel
    let html
    try {
      html = await io.text('https://' + base + (before ? '?before=' + before : '?q=' + query))
    } catch (e) {
      if (e.status === 429 || e.name === 'TimeoutError' || e.name === 'AbortError') stopped = true
      return
    }
    const blocks = html.split(/\sdata-post="/).slice(1)
    let oldest
    for (const block of blocks) {
      const m = /^([a-z0-9_]+)\/(\d{1,12})"/i.exec(block)
      if (!m || m[1] !== channel) continue
      oldest = Math.min(oldest ?? Infinity, +m[2])
      const stamp = block.match(/<time\b[^>]{0,150}\bdatetime="([^"]{1,40})"/)?.[1]
      const body = block.match(
        /<div class="tgme_widget_message_text\b[^>]{0,120}>([\s\S]{1,24000}?)<\/div>/,
      )?.[1]
      if (!body || !stamp) continue
      const text = plain(body)
      const record = forecastFields(text, stamp, true)
      if (
        !record ||
        Number(record.date.slice(0, 4)) !== year ||
        Number(record.date.slice(5, 7)) !== month
      )
        continue
      if (!directory) {
        if (!anchors.has(channel)) anchors.set(channel, new Map())
        anchors.get(channel).set(+record.date.slice(-2), +m[2])
      }
      hits.set(channel, (hits.get(channel) || 0) + 1)
      const previous = byDate.get(record.date)
      // Syndication of one UNE release is not another measurement.
      // If a post contains two peak sections, a separate posting must
      // corroborate one. Keep the other reading on the competing link.
      if (record.second) {
        valid(previous)
        const matches = (v) => v.every((n, i) => n === previous.values[i])
        if (matches(record.values)) record.values = record.second
        else valid(matches(record.second))
      }
      const next = { ...record, ref: base + '/' + m[2], text, directory }
      if (!previous) byDate.set(record.date, next)
      else if (!previous.values.every((x, i) => x === next.values[i])) {
        // Only a unique arithmetically consistent version can resolve a
        // disagreement. Preserve the other release. Never vote by repost.
        const balances = ({ values: [a, b, d] }) => b - a === d
        valid(previous.ref !== next.ref)
        if (balances(previous) === balances(next)) {
          // A second internally consistent regional copy is not a
          // correction. Never select a version by counting syndications.
          valid(balances(next) && previous.ref.split('/')[2] !== channel)
          if (previous.alternative) {
            valid(
              previous.disputed &&
                previous.alternative.values.every((x, i) => x === next.values[i]),
            )
          } else byDate.set(record.date, { ...previous, alternative: next, disputed: true })
          continue
        }
        const [chosen, alternative] = balances(previous) ? [previous, next] : [next, previous]
        valid(
          !chosen.alternative ||
            chosen.alternative.values.every((x, i) => x === alternative.values[i]),
        )
        byDate.set(record.date, { ...chosen, alternative })
      }
    }
    return blocks.length >= 20 ? oldest : undefined
  }
  for (const channel of channels) {
    if (stopped) break
    const oldest = await page(channel, period)
    if (oldest && !stopped) await page(channel, period + '&before=' + oldest)
  }
  // Discover peer channels from the latest public directory, accepting
  // only reviewed, public destinations. Never request URLs from the page.
  if (byDate.size < total && !stopped) {
    let index
    try {
      index = await io.text('https://t.me/s/' + utilityDirectory + '?q=canales+provincia')
    } catch (e) {
      if (e.status === 429 || e.name === 'TimeoutError') stopped = true
    }
    const list = directoryLinks(index || '')
    if (list)
      for (const peer of list.peers) {
        if (stopped || byDate.size === total) break
        await page(peer, period + '+SEN', list.ref)
      }
  }
  // Some indexes expose only the most recent posts. Refine by national
  // subject, then day on channels that actually carried the report.
  const active = [...hits.keys()]
    .filter((c) => channels.includes(c))
    .sort((a, b) => hits.get(b) - hits.get(a))
  const ranked = active.slice(0, 2)
  let remaining = 24
  for (const suffix of ['SEN', ...Array.from({ length: total }, (_, i) => total - i)]) {
    for (const channel of ranked) {
      if (stopped || !remaining || byDate.size === total) return byDate
      if (typeof suffix === 'number' && [...byDate.keys()].some((d) => +d.slice(-2) === suffix))
        break
      remaining--
      await page(
        channel,
        suffix === 'SEN' ? period + '+SEN' : suffix + '+de+' + months[month - 1] + '+de+' + year,
      )
    }
  }
  // Some archives index a leading zero as part of the token.
  for (let day = 1; day < 10; day++)
    for (const channel of ranked) {
      if (stopped || !remaining) return byDate
      if ([...byDate.keys()].some((d) => +d.slice(-2) === day)) break
      remaining--
      await page(channel, '0' + day + '+de+' + months[month - 1] + '+de+' + year)
    }
  // A new heading can change which channels rank first. Try the remaining
  // active indexes for unresolved days, reserving room for a timeline scan.
  for (const c of active.slice(2)) {
    for (let day = 1; day <= total && !stopped && remaining > 5; day++) {
      if ([...byDate.keys()].some((d) => +d.slice(-2) === day)) continue
      remaining--
      await page(c, day + '+de+' + months[month - 1] + '+de+' + year)
    }
  }
  // Date search can omit even a correctly dated post. Read the public
  // timeline backwards from a verified later issue, within the same budget.
  const tried = new Set()
  for (let day = total - 1; day > 0 && !stopped && remaining; day--) {
    if ([...byDate.keys()].some((d) => +d.slice(-2) === day)) continue
    for (const channel of ranked) {
      const later = [...anchors.get(channel)].filter(([n]) => n > day).sort(([a], [b]) => a - b)[0]
      if (!later) continue
      let before = later[1]
      for (let i = 0; i < 5 && remaining && !stopped && before; i++) {
        const key = channel + '/' + before
        if (tried.has(key)) break
        tried.add(key)
        remaining--
        const oldest = await page(channel, null, null, before)
        if (!oldest || oldest >= before || anchors.get(channel).has(day)) break
        before = oldest
      }
      if (anchors.get(channel).has(day)) break
    }
  }
  return byDate
}

function directoryLinks(html) {
  let newest
  for (const block of html.split(/\sdata-post="/).slice(1)) {
    const id = /^([a-z0-9_]+)\/(\d{1,12})"/i.exec(block)
    if (!id || id[1] !== utilityDirectory || +id[2] <= newest?.number) continue
    const body = block.match(
      /<div class="tgme_widget_message_text\b[^>]{0,120}>([\s\S]{1,24000}?)<\/div>/,
    )?.[1]
    if (!body || !/(?:canales.*provinci|provinci.*canales)/i.test(plain(body))) continue
    const links = new Set(
      [...body.matchAll(/<a\s[^>]{0,200}?\bhref="https:\/\/t\.me\/([a-zA-Z0-9_]{4,40})\/?"/g)].map(
        (m) => m[1],
      ),
    )
    if (channels.filter((c) => links.has(c)).length < 3) continue
    newest = {
      number: +id[2],
      ref: 't.me/s/' + utilityDirectory + '/' + id[2],
      peers: [...links].filter((c) => regionalChannels.includes(c)),
    }
  }
  return newest
}
