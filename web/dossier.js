import { report } from './exhibit.js'
import { documents } from './outputs.js'
import { strToU8, zipSync } from './vendor/zip.js'
export async function dossier(pkg, checker) {
  const contents = {
    ...checker,
    ...documents(pkg),
    'index.html': await report(pkg.story, pkg.record, null, pkg.challenge),
    'record.json': JSON.stringify(pkg, null, 2) + '\n',
    'README.txt': `OpenExplora   /   ${pkg.story.visibility}   /   ${pkg.record.id}

Open index.html locally. Expand a comparison to inspect its arithmetic.
Read finding.md as a draft, edit a copy of comparison.svg, and use
timeline.csv to trace decisions. The evidence directory contains selected
exhibits. record.json contains the full submitted extracts and run settings.

${pkg.story.rights}
Downloading does not publish this record. Review all extracts and permissions
before sharing. Original software terms are in LICENSE and NOTICE.

For a package you made or trust, open a terminal here with Node 24.14+.
node --permission --allow-fs-read=. verify.mjs

The checker compares file hashes, replays observations and regenerates the
report, figure, draft and tables. It cannot establish source truth or authorship.
Never execute code received from an untrusted party. To check only the data,
use a trusted checkout of https://github.com/MoRohn/OpenExplora and run
npm run verify -- /path/to/record.json
`,
  }
  const zip = {},
    files = {}
  for (const [name, value] of Object.entries(contents)) {
    const bytes = (zip[name] = strToU8(value))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    files[name] = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join(
      '',
    )
  }
  zip['manifest.json'] = strToU8(
    JSON.stringify({ format: 'openexplora-bundle/1', record: pkg.sha256, files }, null, 2),
  )
  return zipSync(zip, { level: 6, mtime: new Date(2000, 0, 1) })
}
