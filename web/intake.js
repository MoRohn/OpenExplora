async function office(file) {
  const { unzipSync, strFromU8 } = await import('./vendor/zip.js')
  let total = 0
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (
        !/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(
          f.name,
        )
      )
        return false
      if ((total += f.originalSize) > 12000000) throw Error('Office document too large')
      return true
    },
  })
  const parse = (k) => new DOMParser().parseFromString(strFromU8(zip[k]), 'text/xml')
  const all = (n, k) => [...n.getElementsByTagNameNS('*', k)]
  const shared = zip['xl/sharedStrings.xml']
    ? all(parse('xl/sharedStrings.xml'), 'si').map((n) => n.textContent)
    : []
  const result = []
  for (const k of Object.keys(zip).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    if (k.includes('sharedStrings')) continue
    const doc = parse(k)
    if (k.startsWith('xl')) {
      const rows = all(doc, 'row').map((r) => {
        const items = []
        for (const c of all(r, 'c')) {
          const ref = c.getAttribute('r') || ''
          const col = [...ref.replace(/\d/g, '')].reduce(
            (s, ch) => 26 * s + ch.charCodeAt(0) - 64,
            0,
          )
          if (!col || col > 200) continue
          const v = all(c, 'v')[0]?.textContent ?? all(c, 't')[0]?.textContent ?? ''
          items[col - 1] = c.getAttribute('t') === 's' ? shared[+v] : v
        }
        return items.join(',')
      })
      result.push(rows.join('\n'))
    } else
      result.push(
        all(doc, 'p')
          .map((p) =>
            all(p, 't')
              .map((t) => t.textContent)
              .join(''),
          )
          .join('\n'),
      )
    if (result.length === 1 && k.startsWith('xl')) break
  }
  return result.join('\n')
}
export async function extract(file, s, api, demo) {
  if (file.size > 50e6) throw Error('Limit files to 50 MB')
  if (/\.(docx|pptx|xlsx)$/i.test(file.name)) {
    s.kind = 'Office text'
    s.locator = /xlsx$/i.test(file.name) ? 'First sheet · stored values' : 'Text paragraphs'
    s.text = await office(file)
  } else if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await import('./vendor/pdf.mjs')
    pdf.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs'
    const doc = await pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      useSystemFonts: true,
    }).promise
    s.locator = 'Pages 1–' + Math.min(doc.numPages, 12) + ' of ' + doc.numPages
    s.kind = 'PDF text'
    for (let n = 1; n <= Math.min(12, doc.numPages); n++) {
      const page = await doc.getPage(n),
        data = await page.getTextContent()
      s.text +=
        '[p. ' +
        n +
        '] ' +
        (data.items
          .map((x) => x.str)
          .join(' ')
          .trim() || '[unreadable]') +
        '\n'
      if (s.text.length > 30000) break
    }
    await doc.destroy()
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
    s.text = s.text.slice(0, 30000)
    s.error = 'Partial · 30,000 character limit'
  }
  if (!s.text.trim()) s.error = 'Add an observation or transcript'
}
