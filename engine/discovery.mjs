// An empty, manual query is the only entry point. No source or run is sent here.
export function parseWorks(data) {
  const rows = data?.message?.items
  if (!Array.isArray(rows)) throw Error('The catalog response is incomplete.')
  return rows.slice(0, 8).flatMap((item) => {
    const title = item?.title?.[0],
      doi = item?.DOI
    if (
      typeof title !== 'string' ||
      typeof doi !== 'string' ||
      !/^10\.\d{4,9}\/[\w.()/:;-]{1,160}$/i.test(doi)
    )
      return []
    return [
      {
        title: title.slice(0, 240),
        doi,
        url: 'https://doi.org/' + doi,
        year: Number(item.issued?.['date-parts']?.[0]?.[0]) || null,
      },
    ]
  })
}
export function catalog(request = fetch) {
  let last = -Infinity
  const failures = new Map()
  return async (raw) => {
    const q = String(raw || '').trim()
    if (!q || q.length > 160 || /[\r\n@]|https?:|token|password|secret/i.test(q))
      throw Error('Enter a short public search query without identifiers such as email addresses.')
    const now = Date.now()
    if (now - last < 2000) throw Error('Wait two seconds between catalog searches.')
    if (failures.get(q) > now) throw Error('The catalog was unavailable. Try again in one minute.')
    last = now
    const url = new URL('https://api.crossref.org/works')
    url.search = new URLSearchParams({
      'query.bibliographic': q,
      rows: '6',
      select: 'DOI,title,issued',
    })
    try {
      const response = await request(url, {
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'OpenExplora/0.2 (https://github.com/MoRohn/OpenExplora)',
        },
        signal: AbortSignal.timeout(9000),
      })
      if (!response.ok) throw Error('Catalog unavailable')
      const decoder = new TextDecoder()
      let bytes = 0,
        text = ''
      for await (const chunk of response.body) {
        bytes += chunk.length
        if (bytes > 250000) throw Error('Catalog response exceeds the limit.')
        text += decoder.decode(chunk, { stream: true })
      }
      return parseWorks(JSON.parse(text + decoder.decode()))
    } catch {
      if (failures.size >= 12) failures.delete(failures.keys().next().value)
      failures.set(q, now + 60000)
      throw Error('Catalog unavailable or incomplete. Local search remains available.')
    }
  }
}
