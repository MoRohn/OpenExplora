import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { get } from 'node:https'
export function external(ip) {
  if (isIP(ip) !== 4) return false
  const [a, b] = ip.split('.').map(Number)
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && [0, 168].includes(b)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && [18, 19, 51].includes(b)) ||
    (a === 203 && b === 0)
  )
}
export function extractPage(html) {
  const clean = (s) =>
    s
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim()
  const body = html.replace(/<(script|style|footer|nav|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const articles = [...body.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)]
    .map((x) => clean(x[1]))
    .filter(Boolean)
  const text = body
    .split(/<\/(?:p|h[1-6]|li|div|br)>/gi)
    .map(clean)
    .filter(Boolean)
    .join('\n')
  return (articles.length ? articles : [text]).slice(0, 20).map((x) => x.slice(0, 30000))
}
export async function retrieve(link) {
  const url = new URL(link)
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 300
  )
    throw Error('Use a public HTTPS page without credentials.')
  const { address } = await lookup(url.hostname, { family: 4 })
  if (!external(address)) throw Error('Only public pages can be retrieved.')
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        family: 4,
        agent: false,
        lookup: (_h, _o, cb) => cb(null, address, 4),
        signal: AbortSignal.timeout(9000),
        headers: { Accept: 'text/html,text/plain' },
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          !/^text\/(html|plain)/i.test(res.headers['content-type'] || '')
        ) {
          res.destroy()
          reject(Error('Page unavailable. Use an excerpt, export or screenshot.'))
          return
        }
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (s) => {
          raw += s
          if (raw.length > 900000) res.destroy(Error('Page too large'))
        })
        res.on('error', reject)
        res.on('end', () => resolve(extractPage(raw)))
      },
    )
    req.on('error', reject)
  })
}
