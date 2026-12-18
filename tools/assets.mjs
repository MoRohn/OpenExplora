import { copyFileSync as cp, mkdirSync, writeFileSync } from 'node:fs'
import * as icons from 'lucide'
mkdirSync('web/vendor', { recursive: true })
const iconNames =
  'History Plus Paperclip Mic ArrowRight ArrowUpRight ChevronDown ChevronRight CircleHelp Library Monitor LockKeyhole Globe Menu X Check Search FolderOpen FileText Upload Download ArrowLeft Pause Play Square RotateCcw GitFork ShieldCheck Copy ExternalLink Camera Image Trash2 Crop RefreshCw Settings Cpu Link NotebookTabs Clock3 CircleCheck TriangleAlert Package Sun BookOpenCheck PanelRightOpen FlaskConical Lightbulb Info FilePlus HardDrive Laptop BookOpen ListTree Sparkles AudioLines ArrowDown FileSearch ZoomIn'.split(
    ' ',
  )
const paths = Object.fromEntries(
  iconNames.map((n) => [
    n,
    icons[n]
      .map(
        ([tag, attrs]) =>
          '<' +
          tag +
          ' ' +
          Object.entries(attrs)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>',
      )
      .join(''),
  ]),
)
writeFileSync('web/vendor/icons.js', 'export default ' + JSON.stringify(paths))
for (const f of ['manrope', 'space-grotesk', 'dm-sans'])
  cp(
    'node_modules/@fontsource-variable/' + f + '/files/' + f + '-latin-wght-normal.woff2',
    'web/vendor/' + f + '.woff2',
  )
for (const name of ['pdf', 'pdf.worker'])
  cp('node_modules/pdfjs-dist/build/' + name + '.min.mjs', 'web/vendor/' + name + '.mjs')
cp('node_modules/fflate/esm/browser.js', 'web/vendor/zip.js')
for (const p of [
  '@fontsource-variable/dm-sans',
  '@fontsource-variable/manrope',
  '@fontsource-variable/space-grotesk',
  'fflate',
  'pdfjs-dist',
  'lucide',
])
  cp('node_modules/' + p + '/LICENSE', 'web/vendor/' + p.split('/').at(-1) + '-LICENSE.txt')
