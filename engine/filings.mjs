// The IRS distributes both DEFLATE and Deflate64 ZIP members. Read just
// the central directory and exact XML member. Never unpack paths to disk.
import { crc32, inflateRawSync } from 'node:zlib'
function check(b) {
  if (!b) throw Error('Invalid return archive')
}
export function expand64(buf, size) {
  check(Number.isInteger(size) && size > 0 && size <= 8_000_000)
  const out = Buffer.alloc(size)
  let cursor = 0,
    n = 0
  function bits(k) {
    check(cursor + k <= buf.length * 8)
    let v = 0
    for (let i = 0; i < k; i++, cursor++) v |= ((buf[cursor >> 3] >> (cursor & 7)) & 1) << i
    return v
  }
  function decoder(lengths) {
    const codes = new Map()
    let code = 0
    for (let k = 1; k <= 15; k++) {
      code *= 2
      for (let i = 0; i < lengths.length; i++)
        if (lengths[i] === k) {
          check(code < 1 << k)
          codes.set((1 << k) + code++, i)
        }
    }
    return () => {
      let prefix = 1
      for (let i = 0; i < 15; i++) {
        prefix = prefix * 2 + bits(1)
        if (codes.has(prefix)) return codes.get(prefix)
      }
      throw Error('Malformed code')
    }
  }
  let final
  do {
    final = bits(1)
    const type = bits(2)
    check(type !== 3)
    if (!type) {
      cursor = (cursor + 7) & ~7
      const len = bits(16)
      check(len + bits(16) === 65535 && n + len <= size)
      for (let i = 0; i < len; i++) out[n++] = bits(8)
      continue
    }
    let literal, distance
    if (type === 1) {
      literal = decoder(
        Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
      )
      distance = decoder(Array(32).fill(5))
    } else {
      const l = bits(5) + 257,
        d = bits(5) + 1,
        c = bits(4) + 4
      const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15],
        lengths = Array(19).fill(0)
      for (let i = 0; i < c; i++) lengths[order[i]] = bits(3)
      const next = decoder(lengths),
        tree = []
      while (tree.length < l + d) {
        const symbol = next()
        if (symbol < 16) tree.push(symbol)
        else {
          check(symbol !== 16 || tree.length)
          const repeat = symbol === 16 ? 3 + bits(2) : symbol === 17 ? 3 + bits(3) : 11 + bits(7)
          tree.push(...Array(repeat).fill(symbol === 16 ? tree.at(-1) : 0))
        }
      }
      check(tree.length === l + d && tree[256])
      literal = decoder(tree.slice(0, l))
      distance = decoder(tree.slice(l))
    }
    while (true) {
      const x = literal()
      if (x === 256) break
      check(x < 286 && n < size)
      if (x < 256) {
        out[n++] = x
        continue
      }
      const a = x - 257,
        extra = (a >> 2) - 1
      let count =
        x === 285 ? 3 + bits(16) : a < 8 ? 3 + a : 3 + ((4 + (a % 4)) << extra) + bits(extra)
      const b = distance(),
        k = (b >> 1) - 1
      const offset = b < 4 ? 1 + b : 1 + ((2 + (b % 2)) << k) + bits(k)
      check(n >= offset && n + count <= size)
      while (count-- > 0) {
        out[n] = out[n - offset]
        n++
      }
    }
  } while (!final)
  check(n === size)
  return out
}
const base = 'https://apps.irs.gov/pub/epostcard/990/xml/'
async function member(read, url, id) {
  const name = id + '_public.xml'
  const last = await read(url, '-65536')
  const e = last.lastIndexOf(Buffer.from('PK\x05\x06'))
  check(e >= 0 && e + 22 + last.readUInt16LE(e + 20) === last.length)
  const length = last.readUInt32LE(e + 12),
    offset = last.readUInt32LE(e + 16)
  check(length > 0 && length <= 24_000_000)
  const data = await read(url, offset + '-' + (offset + length - 1))
  for (let i = 0; i < data.length;) {
    check(data.readUInt32LE(i) === 0x02014b50)
    const end = i + 46 + data.readUInt16LE(i + 28)
    const file = data.toString('ascii', i + 46, end)
    if (file.split('/').at(-1) === name) {
      const method = data.readUInt16LE(i + 10),
        start = data.readUInt32LE(i + 42),
        compressed = data.readUInt32LE(i + 20),
        size = data.readUInt32LE(i + 24)
      check(compressed <= 2_000_000 && size > 0 && size <= 8_000_000 && [8, 9, 0].includes(method))
      const body = await read(url, start + '-' + Math.min(start + compressed + 1023, offset - 1))
      check(
        body.readUInt32LE(0) === 0x04034b50 &&
          body.readUInt16LE(8) === method &&
          body.toString('ascii', 30, 30 + body.readUInt16LE(26)) === file,
      )
      const pos = 30 + body.readUInt16LE(26) + body.readUInt16LE(28)
      const bytes = body.subarray(pos, pos + compressed)
      check(bytes.length === compressed)
      const raw =
        method === 9
          ? expand64(bytes, size)
          : method === 8
            ? inflateRawSync(bytes, { maxOutputLength: size })
            : bytes
      check(raw.length === size && crc32(raw) === data.readUInt32LE(i + 16))
      return raw.toString('utf8')
    }
    i = end + data.readUInt16LE(i + 30) + data.readUInt16LE(i + 32)
  }
}
export async function filing(read, { batch, id }) {
  check(/^20\d{2}_TEOS_XML_\d{2}[A-Za-z]$/.test(batch) && /^\d{18}$/.test(id))
  // The index sometimes records the first part for a split monthly release.
  const head = batch.slice(0, -1)
  for (const suffix of new Set([batch.at(-1).toUpperCase(), batch.at(-1), 'A', 'B', 'C', 'D'])) {
    const url = base + batch.slice(0, 4) + '/' + head + suffix + '.zip'
    try {
      const xml = await member(read, url, id)
      if (xml) return { xml, url }
    } catch (error) {
      if (error.status !== 404) throw error
    }
  }
  throw Error('Missing filing')
}
