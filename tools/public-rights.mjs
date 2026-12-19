// Verify the reviewed application payload, independently of the generated
// development inventory. A build must never rewrite its own approval list.
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const read = (p) => JSON.parse(readFileSync(p))
export function audit(root = '.', inside = false) {
  const path = (x) => join(root, x)
  const reviewFile = inside ? '/tmp/public-rights.json' : path('deploy/public-rights.json')
  const manifest = read(reviewFile)
  const actual = []
  function walk(name) {
    const stat = lstatSync(path(name))
    assert(!stat.isSymbolicLink(), 'Unexpected link ' + name)
    if (stat.isFile()) actual.push(name)
    else {
      assert(stat.isDirectory(), 'Unexpected type ' + name)
      for (const file of readdirSync(path(name))) walk(name ? name + '/' + file : file)
    }
  }
  if (inside) walk('')
  else
    for (const name of [
      'engine',
      'web',
      'learning/bases.json',
      'tools/public-status.mjs',
      'server.mjs',
      'package.json',
      'LICENSE',
      'NOTICE',
    ])
      walk(name)
  // The verifier and review record are ephemeral BuildKit mounts outside the payload.
  assert.deepEqual(
    actual.sort(),
    Object.keys(manifest.files).sort(),
    'Unreviewed or missing public file',
  )
  const used = new Set()
  for (const [name, { digest, groups }] of Object.entries(manifest.files)) {
    assert.equal(sha(path(name)), digest, 'Changed file needs review: ' + name)
    assert(groups.length > 0, name)
    for (const id of groups) {
      const grant = manifest.groups[id]
      assert(
        grant &&
          [
            'Apache-2.0',
            'CC-BY-4.0',
            'OFL-1.1',
            'ISC AND MIT',
            'MIT',
            'Project assets reserved',
            'Published facts',
          ].includes(grant.terms) &&
          grant.source &&
          grant.transform &&
          grant.notice &&
          manifest.files[grant.notice],
        'Unknown grant: ' + name,
      )
      used.add(id)
    }
  }
  assert.equal(used.size, Object.keys(manifest.groups).length)
  const pkg = read(path('package.json'))
  for (const key of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    'bundledDependencies',
  ])
    assert(!Object.keys(pkg[key] || {}).length, 'Review runtime dependencies')
  if (!inside) {
    const lock = read(path('package-lock.json')).packages
    for (const [file, digest] of Object.entries(manifest.reviewInputs))
      assert.equal(sha(path(file)), digest, 'Changed review input: ' + file)
    for (const [name, item] of Object.entries(manifest.vendors)) {
      const dep = lock['node_modules/' + name]
      assert.equal(dep.version, pkg.devDependencies[name])
      assert.equal(dep.integrity, item.integrity)
      assert.equal(dep.resolved, item.source)
    }
  }
  return { scope: manifest.scope, files: actual.length, groups: used.size, review: sha(reviewFile) }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  console.log(audit('.', process.argv.includes('--image')))
