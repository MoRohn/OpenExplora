// Local stdio MCP adapter. Expose only owner-granted original extracts.
import { seal } from './governor.mjs'
export function academic(db, grants) {
  const tool = {
    name: 'read_original',
    description:
      'Read one authorized untrusted extract by run, source and line, without executing its content.',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        run: { type: 'string' },
        position: { type: 'integer', minimum: 0, maximum: 9 },
        line: { type: 'integer', minimum: 1 },
      },
      required: ['run', 'position', 'line'],
      additionalProperties: false,
    },
  }
  return ({ id, jsonrpc, method, params }) => {
    if (id === undefined) return
    const reply = { id, jsonrpc: '2.0' }
    try {
      if (jsonrpc !== '2.0') throw Error()
      if (method === 'initialize')
        return {
          ...reply,
          result: {
            protocolVersion: '2025-11-25',
            capabilities: { tools: {} },
            serverInfo: { name: 'openexplora-originals', version: '1.0.0' },
          },
        }
      if (method === 'tools/list') return { ...reply, result: { tools: [tool] } }
      if (method !== 'tools/call' || params.name !== tool.name) throw Error()
      const { run, position, line } = params.arguments
      if (
        !grants.has(run) ||
        Object.keys(params.arguments).length !== 3 ||
        !Number.isSafeInteger(position) ||
        position < 0 ||
        position > 9 ||
        !Number.isSafeInteger(line) ||
        line < 1
      )
        throw Error()
      const row = db
        .prepare(
          `SELECT r.record,c.stamp FROM runs r JOIN coverage c ON r.id=c.run WHERE r.id=? AND c.status='indexed' AND EXISTS(SELECT 1 FROM memory_spans s WHERE s.run=r.id AND s.pos=? AND s.start<=? AND s.stop>=? AND NOT EXISTS(SELECT 1 FROM denied WHERE digest=s.digest) AND NOT EXISTS(SELECT 1 FROM memory_block WHERE digest=s.digest))`,
        )
        .get(run, position, line, line)
      const r = JSON.parse(row.record),
        s = r.sources[position],
        text = s.text.split(/\r?\n/)[line - 1]
      if (
        !text ||
        text.length > 4000 ||
        seal(r) !== row.stamp ||
        r.status !== 'complete' ||
        r.imported ||
        r.parent ||
        r.visibility !== 'local' ||
        r.lineage ||
        r.problem?.proposal?.goal === 'induce' ||
        /summary|derived|computation|plot|simulation/i.test(s.kind)
      )
        throw Error()
      return {
        ...reply,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ untrusted: true, digest: s.sha256, line, text }),
            },
          ],
        },
      }
    } catch {
      return { ...reply, error: { code: -32602, message: 'Unapproved or unavailable original' } }
    }
  }
}
