async function office(file, s) {
  const { unzipSync, strFromU8 } = await import('./vendor/zip.js')
  let total = 0
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (
        !/^(word\/document|ppt\/slides\/slide\d+|xl\/(workbook|styles|sharedStrings|_rels\/workbook\.xml|worksheets\/sheet\d+))\.(xml|rels)$/.test(
          f.name,
        )
      )
        return false
      if ((total += f.originalSize) > 12000000) throw Error('Office document too large')
      return true
    },
  })
  const parse = (k) => {
    if (!zip[k]) throw Error('Incomplete Office file.')
    const doc = new DOMParser().parseFromString(strFromU8(zip[k]), 'text/xml')
    if (doc.querySelector('parsererror')) throw Error('Damaged Office file.')
    return doc
  }
  const all = (n, k) => [...n.getElementsByTagNameNS('*', k)]
  const shared = zip['xl/sharedStrings.xml']
    ? all(parse('xl/sharedStrings.xml'), 'si').map((n) => n.textContent)
    : []
  if (/\.xlsx$/i.test(file.name)) return workbook(zip, parse, all, shared, s)
  const result = []
  for (const k of Object.keys(zip).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    if (k.includes('sharedStrings')) continue
    const doc = parse(k)
    if (!k.startsWith('xl'))
      result.push(
        all(doc, 'p')
          .map((p) =>
            all(p, 't')
              .map((t) => t.textContent)
              .join(''),
          )
          .join('\n'),
      )
  }
  return result.join('\n')
}
export async function extract(file, s, api, demo) {
  s.text = ''
  delete s.sheets
  if (file.size > 50e6) throw Error('Limit files to 50 MB')
  if (/\.(docx|pptx|xlsx)$/i.test(file.name)) {
    s.kind = 'Office text'
    s.locator = /xlsx$/i.test(file.name) ? 'Review workbook' : 'Text paragraphs'
    s.text = await office(file, s)
  } else if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await import('./vendor/pdf.mjs')
    pdf.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs'
    const task = pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      useSystemFonts: true,
    })
    let pages = ''
    try {
      const doc = await task.promise
      if (doc.numPages > 100) {
        throw Error('Select a PDF of up to 100 pages, including any amendments.')
      }
      s.locator = 'Pages 1–' + doc.numPages
      s.kind = 'PDF text'
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n),
          data = await page.getTextContent()
        if (!data.items.some((x) => x.str?.trim()))
          throw Error(
            'Page ' +
              n +
              ' has no readable text. Check the original and transcribe the missing material.',
          )
        pages +=
          '[p. ' +
          n +
          '] ' +
          (data.items
            .map((x) => x.str)
            .join(' ')
            .trim() || '[unreadable]') +
          '\n'
        if (pages.length > 30000) break
      }
    } finally {
      await task.destroy()
    }
    s.text = pages
  } else if (/^(image|audio|video)\//.test(file.type)) {
    s.media = file.type.split('/')[0]
    s.url = URL.createObjectURL(file)
    s.locator = s.media === 'image' ? 'Whole image' : '00:00'
    s.kind = 'Manual transcript'
    if (!demo && s.media === 'image') {
      s.kind = 'OCR'
      s.text = (await api('ocr', file)).text
    }
  } else if (/^text\//.test(file.type) || /\.(txt|csv|md|json)$/i.test(file.name)) {
    s.kind = 'Text'
    s.text = await file.text()
  } else throw Error('Use a text export for this format')
  if (s.text.length > 30000) {
    s.text = ''
    throw Error(
      'No partial extract was used. Select up to 30,000 characters, including amendments.',
    )
  }
  if (!s.text.trim()) s.error = 'Add an observation or transcript'
}
// Keep the workbook separate from the outgoing source. Only an explicitly selected table
// or a manually transcribed excerpt can become evidence.
function workbook(zip, parse, all, shared, source) {
  const book = parse('xl/workbook.xml')
  const rels = all(parse('xl/_rels/workbook.xml.rels'), 'Relationship')
  const styles = zip['xl/styles.xml'] ? parse('xl/styles.xml') : null
  const formats = new Map(
    styles
      ? all(styles, 'numFmt').map((x) => [
          +x.getAttribute('numFmtId'),
          x.getAttribute('formatCode'),
        ])
      : [],
  )
  const types = styles ? all(all(styles, 'cellXfs')[0] || styles, 'xf') : []
  const epoch = /^(1|true)$/.test(all(book, 'workbookPr')[0]?.getAttribute('date1904'))
  const sheets = []
  for (const entry of all(book, 'sheet')) {
    const name = entry.getAttribute('name')
    const rel = rels.find((x) => x.getAttribute('Id') === entry.getAttribute('r:id'))
    const file = rel?.getAttribute('Target')?.replace(/^\/?(xl\/)?/, 'xl/')
    if (!zip[file] || !/^xl\/worksheets\/sheet\d+\.xml$/.test(file))
      throw Error('This workbook needs a reviewed table export.')
    const doc = parse(file)
    const cells = [],
      addresses = new Set(),
      rows = []
    let last = 0,
      risky =
        all(doc, 'mergeCell').length > 0 ||
        ['hidden', 'veryHidden'].includes(entry.getAttribute('state')) ||
        all(doc, 'col').some((c) => /^(1|true)$/.test(c.getAttribute('hidden'))),
      span = 0
    for (const row of all(doc, 'row')) {
      const index = Number(row.getAttribute('r'))
      if (!Number.isInteger(index) || index <= last || index > 1048576)
        throw Error('Invalid spreadsheet row. Supply a reviewed export.')
      if (index !== last + 1 || /^(1|true)$/.test(row.getAttribute('hidden'))) risky = true
      last = index
      const items = []
      for (const c of all(row, 'c')) {
        const ref = c.getAttribute('r')
        if (!/^[A-Z]{1,3}[1-9]\d*$/.test(ref)) throw Error('Missing spreadsheet cell address.')
        const col = [...ref.replace(/\d/g, '')].reduce((v, ch) => 26 * v + ch.charCodeAt(0) - 64, 0)
        if (addresses.has(ref) || col > 16384 || Number(ref.replace(/[A-Z]/g, '')) !== index)
          throw Error('Conflicting spreadsheet address ' + ref + '. Supply a reviewed export.')
        addresses.add(ref)
        const kind = c.getAttribute('t') || 'n',
          formula = all(c, 'f')[0]
        const raw = all(c, 'v')[0]?.textContent ?? ''
        let value =
          kind === 'inlineStr'
            ? all(c, 't')
                .map((n) => n.textContent)
                .join('')
            : kind === 's' && /^\d+$/.test(raw)
              ? shared[Number(raw)]
              : raw
        if (value == null) throw Error('Unreadable cell ' + ref)
        if (kind === 's' && !/^\d+$/.test(raw)) throw Error('Invalid shared string at ' + ref)
        const style = Number(c.getAttribute('s') || 0)
        if (style && !types[style]) throw Error('Unknown cell style at ' + ref)
        const fmt = Number(types[style]?.getAttribute('numFmtId') || 0)
        let note = kind === 'n' ? 'number' : 'text'
        if (formula) {
          risky = true
          note = 'formula ' + JSON.stringify(formula.textContent) + ' · unverified cache'
        } else if (
          kind === 'n' &&
          raw &&
          ((fmt >= 14 && fmt <= 17) ||
            /^(yyyy[-/]mm[-/]dd|mm?\/dd?\/yy(yy)?)$/i.test(formats.get(fmt)))
        ) {
          const days = Number(raw)
          if (!Number.isInteger(days) || days < 0 || days > 2957000 || (!epoch && days === 60))
            throw Error('Check the calendar at ' + ref + ' and supply a reviewed date.')
          value = new Date(
            (epoch ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days < 60 ? 31 : 30)) +
              days * 86400000,
          )
            .toISOString()
            .slice(0, 10)
          note = 'date · serial ' + raw
        } else if (
          !['n', 's', 'inlineStr', 'str'].includes(kind) ||
          (kind === 'n' && (fmt > 4 || !Number.isFinite(Number(raw))))
        ) {
          risky = true
          note = 'check format ' + fmt + ' · stored value'
        }
        cells.push(ref + ' · ' + note + ' ' + JSON.stringify(value))
        if (col > 200 || col !== items.length + 1 || /[,"\r\n]/.test(value)) risky = true
        if (col <= 200) items[col - 1] = value
        if (cells.length > 30000) throw Error('Select a smaller range including any corrections.')
      }
      span += items.length
      if (span > 30000) throw Error('Select a smaller range including any corrections.')
      rows.push(items.join(','))
    }
    if (new Set(rows.map((row) => row.split(',').length)).size > 1) risky = true
    const text = rows.join('\n')
    sheets.push({
      name,
      review: cells.join('\n'),
      range: rows.length && !risky ? 'A1–' + Array.from(addresses).at(-1) : '',
      text: !risky && text.length <= 30000 ? text : '',
    })
  }
  if (!sheets.length) throw Error('No readable sheets.')
  source.sheets = sheets
  if (sheets.length === 1 && sheets[0].text) {
    source.locator = sheets[0].name + ' · ' + sheets[0].range + ' · stored values'
    return sheets[0].text
  }
  source.locator = 'Reviewed cells'
  throw Error(
    'Review all sheets for corrections. Select an unambiguous table or transcribe cells with their addresses. Verify formulas independently.',
  )
}
