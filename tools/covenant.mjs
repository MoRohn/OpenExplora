// Package only the standalone page and its dependencies for the public site.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zipSync } from 'fflate'

const files = [
  'covenant/index.html',
  'covenant/covenant.css',
  'covenant/print.js',
  'covenant/observatory.webp',
  'covenant/plates.webp',
  'covenant/cover-small.webp',
  'covenant/cover-screen.webp',
  'covenant/plates-screen.webp',
  'brand/wordmark.svg',
  'brand/orbit.svg',
  'vendor/dm-sans.woff2',
  'vendor/dm-sans-LICENSE.txt',
  'vendor/space-grotesk-LICENSE.txt',
]
const site = Object.fromEntries(files.map((file) => [file, readFileSync('web/' + file)]))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/OpenExplora-Covenant-site.zip', zipSync(site))
