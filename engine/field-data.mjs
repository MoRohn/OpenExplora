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
  'EmpresaElectricaDeLaHabana',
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
      /(?:situacion del sen para el |estado del sistema electrico nacional \(sen\) [–-] )(\d\d?) de ([a-z]+) de(?:l)? (\d{4})\b/,
    )
  if (
    !header ||
    (!(onChannel && norm.slice(0, 100).includes('nota informativa')) &&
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
  const peak = Math.max(
    norm.lastIndexOf('horario de maxima demanda'),
    norm.lastIndexOf('hora pico'),
  )
  if (peak < 0) return
  const values = norm
    .slice(peak, peak + 650)
    .match(
      /disponibilidad\D{1,28}(\d{1,2} ?\d{3}|\d{1,3})\s*mw.{0,32}?demanda\D{1,24}(\d{1,2} ?\d{3}|\d{1,3})\s*mw.{0,32}?deficit\D{1,24}(\d{1,2} ?\d{3}|\d{1,3})\s*mw/,
    )
  if (values) return { date, values: values.slice(1).map((n) => Number(n.replace(' ', ''))) }
}
export async function utilityPosts(io, year, month) {
  const byDate = new Map()
  const period = months[month - 1] + '+' + year
  const hits = new Map()
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate()
  let stopped = false
  async function page(channel, query) {
    const base = 't.me/s/' + channel
    let html
    try {
      html = await io.text('https://' + base + '?q=' + query)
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
      hits.set(channel, (hits.get(channel) || 0) + 1)
      const previous = byDate.get(record.date)
      // Syndication of one UNE release is not another measurement.
      if (previous) valid(previous.values.every((x, i) => x === record.values[i]))
      else byDate.set(record.date, { ...record, ref: base + '/' + m[2], text })
    }
    return blocks.length >= 20 ? oldest : undefined
  }
  for (const channel of channels) {
    if (stopped) break
    const oldest = await page(channel, period)
    if (oldest && !stopped) await page(channel, period + '&before=' + oldest)
  }
  // Some indexes expose only the most recent posts. Refine by national
  // subject, then day on channels that actually carried the report.
  const ranked = [...hits.keys()].sort((a, b) => hits.get(b) - hits.get(a)).slice(0, 2)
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
  return byDate
}
