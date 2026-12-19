import { roleOf, traceOf } from './provenance.js'
import { directions, tierFor, withDirection, routePlan, guidance, directionNote } from './guide.js'
import { featuredStudies, studyInputs, studyStage } from './featured-studies.js'
import { showStudy, studyPrompt } from './study-view.js'
import { fieldStudies } from './field-studies.js'
import { stages } from './continuous-fixtures.js'
import { cadence, discrepancy } from './discovery-fixtures.js'
import { initial, revised, transfer, correction } from './research-fixtures.js'
import { studyPanel, story, report, bindPlayer, evidence } from './exhibit.js'
import paths from './vendor/icons.js'
import { samples, methods, problemFor, prepared } from './plans.js'
import { extract } from './intake.js'
const $ = (q) => document.querySelector(q),
  main = $('main'),
  dialog = $('dialog')
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const icon = (n) =>
  n
    ? '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      paths[n] +
      '</svg>'
    : ''
const btn = (id, name, n = '', cls = 'outline') =>
  '<button type="button" data-do="' + id + '" class="' + cls + '">' + icon(n) + name + '</button>'
const round = (id, name, n) =>
  '<button type="button" class="round" data-do="' +
  id +
  '" title="' +
  name +
  '" aria-label="' +
  name +
  '">' +
  icon(n) +
  '</button>'
const primary = (id, name) =>
  '<button class="primary" data-do="' + id + '">' + name + icon('ArrowRight') + '</button>'
const json = (x) => '<pre>' + esc(JSON.stringify(x, null, 2)) + '</pre>'
const detail = (label, content) =>
  '<details><summary>' + label + '</summary>' + content + '</details>'
const field = (label, id, value, type = 'text', extra = '') =>
  '<label>' +
  label +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  extra +
  '></label>'
const area = (label, id, value, rows = 3) =>
  '<label>' +
  label +
  '<textarea rows="' +
  rows +
  '" id="' +
  id +
  '">' +
  esc(value) +
  '</textarea></label>'
const select = (label, id, value, entries) =>
  '<label>' +
  label +
  '<select id="' +
  id +
  '">' +
  entries
    .map(
      ([k, name]) =>
        '<option value="' + k + '" ' + (k === value ? 'selected' : '') + '>' + name + '</option>',
    )
    .join('') +
  '</select></label>'
const examples = [
  ...samples,
  initial,
  revised,
  transfer,
  cadence,
  discrepancy,
  ...stages,
  {
    subject: 'Engineering · fewer boxes',
    title: 'Will a cap save boxes?',
    art: 'city',
    question: 'Would a three-item limit save boxes on seven-item orders at 14 and 15 kg?',
    sources: [],
  },
  {
    subject: 'Engineering · event detection',
    question:
      'My monitor runs for six minutes with ten readings per minute. How can it catch more brief events without taking more readings?',
    sources: [],
  },
  {
    subject: 'Connections · reservoir log',
    question: 'How much water did reservoir RZ-917 release in June 2025?',
    sources: [
      {
        kind: 'Field note',
        label: 'Water survey · synthetic',
        locator: 'June log · row 4',
        text: 'Reservoir RZ-917 released 42 ML in June 2025.',
      },
    ],
  },
  {
    subject: 'Connections · oral history',
    question: 'What did the archivist recall about the summer survey?',
    sources: [
      {
        kind: 'Transcript',
        label: 'Oral history · synthetic',
        locator: 'Interview · 00:12',
        text: 'The archivist said reservoir RZ-917 released 24 ML in June 2025.',
      },
    ],
  },
  ...fieldStudies,
  ...featuredStudies,
]
const featuredStart = examples.length - featuredStudies.length
const studyStart = featuredStart - fieldStudies.length
let suggestedMode = null
let searchResults = []
let archiveReview = null
let glimmerPreference = null
let toastTimer,
  poll,
  info,
  question = '',
  sources = [],
  plan,
  parent = null,
  current,
  recorder,
  stream,
  replay = -1
function toast(s) {
  const el = dialog.open ? $('#message') : $('#toast')
  el.textContent = s
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    el.textContent = ''
  }, 5200)
}
async function api(path, body) {
  const res = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'X-OpenExplora': '1' },
          body: body instanceof Blob ? body : JSON.stringify(body),
        },
  )
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
const { demo } = (info = await api('info'))
const visibility = demo ? 'Public demo' : 'Local only'
const covenantLink =
  '<a class="covenant-link" href="/covenant/" target="_blank" rel="noopener" title="Read the OpenExplora Covenant in a new tab">' +
  icon('BookOpen') +
  'Covenant</a>'
$('header').innerHTML =
  '<a class="logo" href="#home"><img src="/brand/wordmark.svg" alt="OpenExplora"></a><div class="row">' +
  covenantLink +
  btn(
    'library',
    '<span class="hide-sm">' + (demo ? 'Public archive' : 'Library') + '</span>',
    'History',
    'library',
  ) +
  '<div class="sep"></div><button class="pill" data-do="settings"><i class="dot"></i>' +
  visibility +
  icon('ChevronDown') +
  '</button>' +
  round('help', 'Help', 'CircleHelp') +
  '</div>'
$('.library').setAttribute('aria-label', demo ? 'Public archive' : 'Library')
function modal(title, content) {
  dialog.classList.remove('inspection')
  dialog.innerHTML =
    '<div class="stack"><div class="spread"><h2>' +
    title +
    '</h2>' +
    round('close', 'Close', 'X') +
    '</div>' +
    content +
    '<div id="message" class="error" role="alert"></div></div>'
  if (!dialog.open) dialog.showModal()
}
function home(reset = true) {
  clearTimeout(poll)
  dialog.close()
  archiveReview = null
  if (reset) {
    glimmerPreference = null
    suggestedMode = null
    question = ''
    sources.forEach((s) => s.url && URL.revokeObjectURL(s.url))
    sources = []
    parent = null
    plan = null
  }
  main.className = ''
  document.body.className = 'home'
  main.innerHTML =
    '<img class="voyage" src="/brand/voyage.svg" alt=""><h1>What would you like to <em>understand, solve or improve?</em></h1>' +
    (demo
      ? '<div class="notice">Public archive · Your question and reviewed extracts will be public. Only use material cleared for reuse. Review before you submit.</div>'
      : '<div id="changes-home"></div>') +
    '<div class="composer"><div class="chips" id="chips"></div><textarea id="question" aria-label="Exploration question" placeholder="Describe a problem, ask a question or drop your evidence here…" rows="2">' +
    esc(question) +
    '</textarea><div class="spread"><div class="row">' +
    btn('attach', 'Add sources', 'Paperclip', 'attach') +
    (!info.archiveSearch ? '' : btn('archive-search', 'Search Library', 'Search', 'attach')) +
    '<span class="sep"></span>' +
    round('record', 'Record a voice note', 'Mic') +
    '</div>' +
    primary('explore', 'Explore') +
    '</div></div>' +
    (demo
      ? ''
      : '<div class="privacy">Private by default · your work stays in the local archive</div>') +
    '<div class="try">Try an example</div><div class="examples">' +
    featuredStudies
      .map(
        (s, i) =>
          '<button data-do="sample:' +
          (featuredStart + i) +
          '"><img src="/brand/' +
          s.art +
          '.svg" alt=""><span><small>' +
          esc(s.subject) +
          '</small><strong>' +
          esc(s.title) +
          '</strong><span class="sample-meta">' +
          esc(s.note) +
          '</span></span></button>',
      )
      .join('') +
    '</div><div class="more">' +
    btn('all', 'All examples', 'ArrowRight', '') +
    covenantLink +
    '</div>'
  if (!demo)
    api('continuity')
      .then((data) => {
        const fresh = data.directives.find(
          (d) =>
            d.current &&
            d.revision > 1 &&
            Number(localStorage.getItem('revision-' + d.root) || 0) < d.revision,
        )
        const node = $('#changes-home')
        if (node && fresh)
          node.innerHTML = btn(
            'open:' + fresh.current,
            'New finding · ' + esc(fresh.question.slice(0, 85)),
            'History',
          )
      })
      .catch(() => {})
  $('#question').oninput = (e) => {
    suggestedMode = null
    question = e.target.value
    plan = null
  }
  $('#question').onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter')
      act('explore').catch((err) => toast(err.message))
  }
  chips()
}
function chips() {
  if (!$('#chips')) return
  $('#chips').innerHTML = sources
    .map((s, i) =>
      btn(
        'source:' + i,
        '<span>' +
          esc(s.label) +
          ' · ' +
          (s.busy ? 'Reading…' : s.error || !s.text ? 'Review' : 'Ready') +
          '</span>',
        s.error ? 'TriangleAlert' : 'FileText',
        '',
      ),
    )
    .join('')
  $('#chips').hidden = !sources.length
}
function filePicker(callback, accept = '', multiple = false) {
  const el = document.createElement('input')
  el.type = 'file'
  el.accept = accept
  el.multiple = multiple
  el.onchange = () => Promise.resolve(callback([...el.files])).catch((e) => toast(e.message))
  el.click()
}
async function add(files, replace = -1) {
  for (const file of files) {
    if (replace < 0 && sources.length >= 10) {
      toast('Ten sources per Exploration')
      break
    }
    const s = {
      file,
      label: demo ? 'Source ' + (sources.length + 1) : file.name.slice(0, 150),
      text: '',
      kind: 'Text',
      locator: 'Document',
      busy: true,
    }
    if (replace >= 0) sources[replace] = s
    else sources.push(s)
    chips()
    const started = performance.now()
    try {
      await extract(file, s, api, demo)
    } catch (e) {
      s.error = e.message
      s.text = ''
    }
    s.intakeMs = Math.round(performance.now() - started)
    s.busy = false
    if ($('#directive')) {
      reconsider()
      review()
    } else plan = null
    chips()
    if (files.length === 1 && sources.includes(s)) edit(sources.indexOf(s))
  }
}
function plotPreview(s) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(128, 128)
  const bytes = atob(s.text)
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes.charCodeAt(i)
    pixels.data.set([v, v, v, 255], i * 4)
  }
  ctx.putImageData(pixels, 0, 0)
  return (
    '<img style="max-width:100%;width:210px" alt="Reviewed monochrome plot region" src="' +
    canvas.toDataURL() +
    '">'
  )
}
async function loadPlot([file]) {
  if (!file || file.size > 20000000) throw Error('Choose a cropped image under 20 MB.')
  if (file.type.startsWith('video/')) {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    try {
      video.muted = true
      await new Promise((ok, no) => {
        video.onloadeddata = ok
        video.onerror = () => no(Error('Video unavailable. Choose a local MP4 or WebM.'))
        video.src = url
      })
      const sampled = await new Promise((ok, no) => {
        modal(
          'Compare two video frames',
          '<p>Use one dark mark per frame. Each full frame becomes one half of a common crop. Times are in seconds.</p>' +
            field('Left frame', 'timeA', 0, 'number') +
            field('Right frame', 'timeB', Number((video.duration * 0.75).toFixed(3)), 'number') +
            btn('sampleFrames', 'Review frames', 'Clock3'),
        )
        dialog.addEventListener('close', () => ok(null), { once: true })
        $('#timeA').step = $('#timeB').step = 'any'
        $('[data-do="sampleFrames"]').onclick = (event) => {
          event.stopPropagation()
          const t = [$('#timeA').valueAsNumber, $('#timeB').valueAsNumber]
          if (!t.every((x) => x >= 0 && x < video.duration) || t[0] === t[1]) {
            toast('Choose two different times within the video.')
            return
          }
          ok(t)
          dialog.close()
        }
      })
      if (!sampled) return
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d')
      for (const [i, time] of sampled.entries()) {
        // Seek even at zero. A loaded offscreen video can still lack a
        // drawable first frame until the decoder finishes a seek.
        await new Promise((ok, no) => {
          video.onseeked = ok
          video.onerror = no
          video.currentTime = time
        })
        ctx.drawImage(video, 64 * i, 0, 64, 128)
        if (!ctx.getImageData(64 * i, 0, 64, 128).data.some((v, j) => j % 4 === 3 && v > 0))
          throw Error('The video frame could not be decoded. Choose a different timestamp.')
      }
      commitPlot(
        canvas,
        'Video · requested frames ' + sampled.join(' s / ') + ' s · full frame at each time',
      )
      return
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const started = performance.now()
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 128, 128)
  ctx.drawImage(image, 0, 0, 128, 128)
  let region
  if (
    info.model?.installed &&
    info.learning?.policy !== 'baseline' &&
    (image.width > 128 || image.height > 128)
  ) {
    const color = document.createElement('canvas')
    color.width = color.height = 384
    const c = color.getContext('2d')
    c.fillStyle = 'white'
    c.fillRect(0, 0, 384, 384)
    c.drawImage(image, 0, 0, 384, 384)
    const bytes = c.getImageData(0, 0, 384, 384).data
    let rgb = ''
    for (let i = 0; i < bytes.length; i += 4)
      rgb += String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2])
    region = btoa(rgb)
  }
  commitPlot(
    canvas,
    'Full crop · ' + image.width + ' × ' + image.height + ' → 128 × 128',
    region,
    Math.round(performance.now() - started),
  )
  image.close()
}
function commitPlot(canvas, locator, region, intakeMs) {
  const ctx = canvas.getContext('2d')
  const rgba = ctx.getImageData(0, 0, 128, 128).data
  const raw = new Uint8Array(128 * 128)
  for (let i = 0; i < raw.length; i++)
    raw[i] = Math.round((rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000)
  const text = btoa(String.fromCharCode(...raw))
  sources.push({
    text,
    region,
    intakeMs,
    label: 'Reviewed plot',
    kind: 'Plot region',
    locator,
  })
  question = question || 'Which mark reaches higher on this common vertical scale?'
  plan = null
  home(false)
}
function edit(i) {
  if (sources[i]?.kind === 'Plot region')
    return modal(
      'Inspect the crop',
      plotPreview(sources[i]) +
        '<p>Keep one dark mark in each half. Remove axes, text and grid lines. Row zero starts at the top.</p>' +
        btn('remove:' + i, 'Remove', 'Trash2', 'warn'),
    )
  const s = sources[i]
  const tag = s.media === 'image' ? 'img' : s.media
  modal(
    'Inspect source',
    '<p class="sub">' +
      esc(s.kind) +
      ' · ' +
      esc(s.error || 'Check the extraction against the original.') +
      '</p>' +
      (tag
        ? '<' +
          tag +
          ' class="preview" id="media" controls src="' +
          s.url +
          '">' +
          (tag === 'img' ? '' : '</' + tag + '>')
        : '') +
      (s.media && s.media !== 'image' ? btn('stamp', 'Use current timestamp', 'Clock3') : '') +
      (tag === 'img' || tag === 'video'
        ? detail(
            'Crop a region' + (tag === 'video' ? ' from this frame' : ''),
            '<div class="grid">' +
              ['Left', 'Top', 'Width', 'Height']
                .map((x, j) => field(x + ' %', 'crop' + j, j < 2 ? 0 : 100, 'number'))
                .join('') +
              '</div>' +
              btn('crop:' + i, 'Use region', 'Crop'),
          )
        : '') +
      field('Source title', 'label', s.label) +
      scopeFields(s) +
      field('Page, cell, region or timestamp', 'locator', s.locator) +
      area('Evidence · edit to correct or transcribe', 'extract', s.text, 6) +
      '<div class="actions">' +
      btn('remove:' + i, 'Remove', 'Trash2', 'warn') +
      (s.file ? btn('retry:' + i, 'Retry', 'RefreshCw') : '') +
      btn('replace:' + i, 'Replace') +
      primary('save:' + i, 'Save') +
      '</div>',
  )
}
function archiveCard(data) {
  const trial = data.search.prefix
  const active = data.builds?.find((b) => b.state === 'trial')
  const text =
    data.current === false
      ? 'Historical evidence · search again for current sources'
      : data.hit
        ? 'Reused a checked search path'
        : 'Read from local originals'
  const refs =
    data.items
      ?.map((x) =>
        detail(
          esc(x.source.label) + ' · ' + esc(x.role),
          '<small>' +
            esc(x.source.locator) +
            ' · ' +
            esc(x.meta.acquired) +
            ' · ' +
            esc(x.meta.origin) +
            '</small><p class="source-lines">' +
            esc(x.source.text) +
            '</p>' +
            btn('open:' + x.run, 'Open original Exploration', 'History') +
            btn('hide-span:' + x.id, 'Exclude source from search'),
        ),
      )
      .join('') || ''
  return (
    '<section class="archive-card"><b>' +
    text +
    '</b><p>' +
    esc(data.reason) +
    '</p>' +
    '<small>' +
    data.selected.length +
    ' spans · ' +
    Math.ceil(data.ms) +
    ' ms · ' +
    (data.search.rollouts ? data.search.rollouts + ' simulated paths' : 'Direct lookup') +
    (trial ? ' · Private Cartridge consulted' : '') +
    '</small>' +
    refs +
    '<div class="actions">' +
    btn('from-originals', 'Check originals', 'RefreshCw') +
    (data.search.trigger.startsWith('Competing')
      ? btn('plan-search', 'Compare paths', 'GitFork')
      : '') +
    (active && data.canTrain ? btn('trial-search', 'Try private Cartridge', 'FlaskConical') : '') +
    '</div>' +
    (data.canTrain && data.hit && !active
      ? detail(
          'Experimental private memory',
          '<p>Revisited collections can train a source selector. Original evidence still decides the result. This trial may cost more than ordinary search.</p><label><input type="checkbox" id="allow-prefix"> I have permission to train locally on these sources.</label>' +
            btn('build-prefix', 'Train private Cartridge'),
        )
      : '') +
    (data.origins
      ? detail(
          'Original Explorations',
          data.origins
            .map(
              (x) =>
                '<p>' +
                esc(x.role) +
                ' · ' +
                esc(x.locator) +
                '</p>' +
                btn('open:' + x.run, esc(x.label), 'History'),
            )
            .join(''),
        )
      : '') +
    detail(
      'Retrieval details',
      json({ search: data.search, builds: data.builds, revision: data.epoch }),
    ) +
    '</section>'
  )
}
// The review screen only asks for choices that belong to the person posing the question.
function choices(name, legend, value, options) {
  return (
    '<fieldset class="goal-options"><legend>' +
    legend +
    '</legend>' +
    options
      .map(
        ([key, label]) =>
          '<label><input type="radio" name="' +
          name +
          '" value="' +
          key +
          '" ' +
          (key === value ? 'checked' : '') +
          '><span>' +
          label +
          '</span></label>',
      )
      .join('') +
    '</fieldset>'
  )
}
function goalOptions() {
  const goal = problemFor(question, plan, sources)
  if (goal.proposal?.goal === 'optimize')
    return choices('priority', 'What matters more?', goal.proposal.primary || 'late', [
      ['late', 'Meet more deadlines'],
      ['elapsed', 'Finish sooner'],
    ])
  if (plan.method === 'handling' || (plan.method === 'discovery' && !goal.schedule))
    return choices('required', 'Does the item limit have to stay?', goal.required ? 'yes' : 'no', [
      ['no', 'It’s flexible'],
      ['yes', 'Keep the limit'],
    ])
  return ''
}
function reconsider() {
  const tier = tierFor(plan, demo)
  question = $('#directive').value.trim()
  if (!archiveReview) {
    const next = routePlan(question, sources)
    if (plan.method === next.method && next.method === 'research') next.lesson = plan.lesson
    if ($('#study-focus')) next.focus = $('#study-focus').value.trim()
    plan = withDirection(next, tier, demo)
  }
}
function deeperFinding(pkg) {
  const note = directionNote(pkg)
  return note
    ? '<aside class="review-insight">' +
        icon('Search') +
        '<div><b>' +
        esc(note.title) +
        '</b><p>' +
        esc(note.summary) +
        '</p>' +
        detail(esc(note.example), '<p>' + esc(note.detail) + '</p>') +
        '</div></aside>'
    : ''
}
function review() {
  const entering = !$('#directive')
  main.className = 'review-page'
  document.body.className = ''
  const tier = tierFor(plan, demo)
  plan = withDirection(plan, tier, demo)
  plan.brief = true
  const hero =
    '<div class="review-top">' +
    btn('back', 'Edit inputs', 'ArrowLeft', 'review-back') +
    (demo ? '<span>' + icon('Globe') + 'Public preview</span>' : '') +
    '</div>' +
    '<h1 class="review-sr">Plan your Exploration</h1>' +
    '<div class="review-question"><textarea aria-label="Your question" maxlength="2000" rows="1" id="directive" placeholder="What would you like to explore?">' +
    esc(question) +
    '</textarea>' +
    '<button type="button" class="edit-question" title="Edit question" aria-label="Edit question"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4l4 4M4 20l5-1L21 7a2.8 2.8 0 0 0-4-4L5 15Z"/></svg></button></div>' +
    '<div id="review-sources">' +
    (archiveReview ? '' : '<div id="chips" class="chips"></div>') +
    '</div>' +
    '<div class="route-line">' +
    icon('Sparkles') +
    '<p aria-live="polite" id="route-tip"></p></div><div id="review-goals"></div>'
  const cards =
    '<fieldset class="directions"><legend>How far should we explore?</legend><div>' +
    directions
      .filter(([id]) => !demo || id !== 'ongoing')
      .map(
        ([id, title, text]) =>
          '<label class="direction"><input type="radio" name="depth" value="' +
          id +
          '" ' +
          (tier === id ? 'checked' : '') +
          '>' +
          '<span class="direction-art ' +
          id +
          '" aria-hidden="true"><span>' +
          icon('Check') +
          '</span></span>' +
          '<span class="direction-copy"><strong>' +
          title +
          '</strong><span>' +
          text +
          '</span></span></label>',
      )
      .join('') +
    '</div></fieldset>'
  main.innerHTML =
    hero +
    (archiveReview ? archiveCard(archiveReview) : '') +
    '<div id="review-visual"></div>' +
    cards +
    (demo
      ? '<div class="notice">Your question, sources and result will be public. Review them before publishing.</div>'
      : '') +
    (!demo && !parent && !archiveReview && ['outlook', 'research'].includes(plan.method)
      ? '<details class="project-brief"><summary>Project note</summary><label>What matters when you revisit this? <textarea id="study-focus" maxlength="600" rows="2" placeholder="Add a constraint or a question to carry forward.">' +
        esc(plan.focus || '') +
        '</textarea></label></details>'
      : '') +
    '<div class="review-footer"><div id="review-assist"></div>' +
    primary(demo ? 'preview' : 'run', demo ? 'Preview publication' : 'Start Exploration') +
    '</div>'
  chips()
  const input = $('#directive')
  const resize = () => {
    input.classList.toggle('detailed', input.value.length > 150)
    input.style.height = 'auto'
    input.style.height = Math.ceil(input.scrollHeight + 2) + 'px'
  }
  const describe = () => {
    const changed = archiveReview && question !== archiveReview.question
    $('#route-tip').textContent = !question
      ? 'Add a question so I can choose what to check.'
      : changed
        ? 'Your question changed. Check the originals again to update the evidence.'
        : studyPrompt(question, sources) || guidance(question, plan, sources)
    $('#review-goals').innerHTML = goalOptions()
    $('#review-visual').innerHTML =
      plan.method === 'figure' && sources[0]?.kind === 'Plot region'
        ? plotPreview(sources[0]) +
          '<p>Both marks need the same scale, increasing upward.</p>' +
          (sources[0].region
            ? '<label class="row"><input type="checkbox" id="color-review">Let Glimmer inspect this crop in colour at 384 × 384. Only the monochrome sample is archived.</label>'
            : '')
        : ''
    const enabled = glimmerPreference ?? plan.depth !== 'focused'
    $('#review-assist').innerHTML =
      (!demo && info.model?.installed && !['figure', 'handling', 'retrieval'].includes(plan.method)
        ? '<label class="review-toggle"><input type="checkbox" id="glimmer" ' +
          (enabled ? 'checked' : '') +
          '><span aria-hidden="true"></span>Let Glimmer lead</label>'
        : '<span class="quiet-check">' +
          icon(demo ? 'Globe' : 'ShieldCheck') +
          (demo ? 'Review before sharing' : 'Checks run on this device') +
          '</span>') +
      (!demo && plan.depth === 'ongoing'
        ? '<label class="review-toggle"><input type="checkbox" id="when-idle" ' +
          (plan.mode === 'idle' ? 'checked' : '') +
          '><span aria-hidden="true"></span>Work while idle</label>'
        : '') +
      (plan.method === 'research' && !demo && !archiveReview && info.policy?.enabled
        ? '<label class="review-toggle"><input id="use-lesson" type="checkbox" ' +
          (plan.lesson !== false ? 'checked' : '') +
          '><span aria-hidden="true"></span>Follow validated references</label>'
        : '') +
      (plan.method === 'discovery' && !demo
        ? btn('recall', 'Add prior evidence', 'History', 'review-recall')
        : '')
  }
  describe()
  resize()
  document.fonts.ready.then(() => {
    if (input.isConnected) resize()
  })
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(() => {
      if (input.isConnected) resize()
      else observer.disconnect()
    })
    observer.observe(main.querySelector('.review-top'))
  }
  $('.edit-question').onclick = () => {
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }
  input.oninput = () => {
    resize()
    reconsider()
    describe()
  }
  input.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      main.querySelector('.review-footer .primary').click()
    }
  }
  main.onchange = (e) => {
    if (!$('#directive')) return
    const el = e.target
    if (el.name === 'depth') {
      plan = withDirection(plan, el.value, demo)
      describe()
    } else if (el.name === 'priority' || el.name === 'required') {
      plan[el.name] = el.name === 'required' ? el.value === 'yes' : el.value
      $('#route-tip').textContent = guidance(question, plan, sources)
    } else if (el.id === 'glimmer') glimmerPreference = el.checked
    else if (el.id === 'when-idle') plan.mode = el.checked ? 'idle' : 'keep'
    else if (el.id === 'use-lesson') plan.lesson = el.checked
  }
  if (entering) window.scrollTo(0, 0)
}
function readPlan() {
  if (!$('#directive')) return
  if (question !== $('#directive').value.trim()) reconsider()
  plan.brief = true
  if ($('#study-focus')) plan.focus = $('#study-focus').value.trim()
  if (plan.method === 'research')
    plan.lesson = !demo && (!!archiveReview || !!$('#use-lesson')?.checked)
}
function payload() {
  readPlan()
  if (sources.some((s) => s.busy)) throw Error('Wait for source processing.')
  if (sources.some((s) => !s.text.trim()))
    throw Error('Review the empty source or remove it before starting.')
  if (!question) throw Error('Enter a question to start exploring.')
  if (archiveReview && archiveReview.question !== question)
    throw Error('Check originals again to refresh the evidence for this question.')
  return prepared({
    question,
    sources: sources.map(({ text, label, kind, locator }) => ({ text, label, kind, locator })),
    plan,
    parent,
    recall: archiveReview?.token,
    ...(!demo ? { intakeMs: sources.map((s) => s.intakeMs ?? null) } : {}),
  })
}
function comparison(w, p) {
  const colors = [
    '#99d5be',
    '#fac17e',
    '#b9ccec',
    '#e9b6ae',
    '#d0c3ed',
    '#d2d994',
    '#9ce0ec',
    '#edcae5',
    '#b4cec7',
  ]
  const draw = (title, boxes) => {
    const ids = w.list.map((n, i) => ({ n, i }))
    return (
      '<div><h3>' +
      title +
      '</h3><small>' +
      boxes.length +
      ' boxes</small>' +
      boxes
        .map((b) => {
          const sum = b.reduce((s, x) => s + x, 0)
          return (
            '<div class="box">' +
            b
              .map((n) => {
                const { i } = ids.splice(
                    ids.findIndex((x) => x.n === n),
                    1,
                  )[0],
                  letter = String.fromCharCode(65 + i)
                return (
                  '<span tabindex="0" data-item="' +
                  letter +
                  '" style="width:' +
                  (n * 100) / p.capacity +
                  '%;background:' +
                  colors[i] +
                  '">' +
                  n +
                  '<small>' +
                  letter +
                  '</small></span>'
                )
              })
              .join('') +
            '</div><small>' +
            sum +
            ' kg · ' +
            (p.capacity - sum) +
            ' kg spare</small>'
          )
        })
        .join('') +
      '</div>'
    )
  }
  const total = w.list.reduce((a, b) => a + b, 0)
  const bound = Math.max(Math.ceil(total / p.capacity), Math.ceil(w.list.length / p.limit))
  return (
    '<section class="card stack"><div class="spread"><b>' +
    p.capacity +
    ' kg boxes · ' +
    (p.limit === 10 ? 'unlimited items' : 'up to ' + p.limit + ' items each') +
    '</b><small>Each letter tracks one item</small></div><div class="grid packing">' +
    draw('Heaviest first', w.baseline) +
    draw('Optimal', w.optimal) +
    '</div><p>' +
    total +
    ' kg across ' +
    w.list.length +
    ' items requires at least ' +
    bound +
    ' boxes under these limits. ' +
    (bound === w.optimal.length
      ? 'The second packing reaches that bound.'
      : 'Exhaustive partitions establish the minimum.') +
    '</p>' +
    btn(
      'two',
      p.limit === 2 ? 'Remove the two-item limit' : 'Try at most two items per box',
      'GitFork',
    ) +
    '</section>'
  )
}
function visualize(r, steps) {
  const w = steps.findLast((s) => s.artifact.witness)?.artifact.witness
  if (w) return comparison(w, r.plan)
  const a = steps[0]?.artifact
  if (Array.isArray(a?.groups)) {
    const scale = Math.max(...a.groups.map((g) => Math.abs(g.mean)), 1)
    return (
      '<div class="stack card"><b>' +
      esc(a.column) +
      '</b>' +
      a.groups
        .map(
          (g) =>
            '<div>' +
            esc(g.label) +
            ' · ' +
            Number(g.mean.toFixed(3)) +
            '<div class="bar" style="width:' +
            (100 * Math.abs(g.mean)) / scale +
            '%"></div><small>' +
            g.points.length +
            ' observations</small></div>',
        )
        .join('') +
      '</div>'
    )
  }
  if (a?.refs)
    return (
      '<div class="stack card"><h3>Passages to compare</h3>' +
      a.refs
        .slice(0, 5)
        .map(
          (x) =>
            '<div><small>' +
            esc(r.sources[x.source - 1].label) +
            ' · ' +
            esc(x.location) +
            '</small><p>' +
            esc(x.text) +
            '</p></div>',
        )
        .join('') +
      '</div>'
    )
  return ''
}
function connections(items) {
  if (demo || !items?.length) return ''
  return (
    '<section class="relationships"><h2>Connections across Explorations</h2>' +
    items
      .map(
        (x) =>
          '<article><small>' +
          esc(
            {
              observation: 'New observation',
              analogy: 'Test idea · related method',
              method: 'Tested method',
              lead: 'Source lead',
              conflict: 'Possible conflict',
              units: 'Incompatible units',
              join: 'Matching keys',
            }[x.kind],
          ) +
          '</small><h3>' +
          esc(x.question) +
          '</h3><p>' +
          esc(x.reason) +
          '</p>' +
          (x.left ? '<blockquote>' + esc(x.left) + '</blockquote>' : '') +
          (x.right ? '<blockquote>' + esc(x.right) + '</blockquote>' : '') +
          '<p class="sub">' +
          esc(x.next) +
          '</p>' +
          btn('open:' + x.id, 'Inspect related Exploration', 'ArrowRight') +
          '</article>',
      )
      .join('') +
    '</section>'
  )
}
function timeline(r) {
  const d = current.standing
  if (!d || demo) return ''
  const earlier = d.current && d.current !== r.id
  const pending = d.state === 'running' || (d.dirty && d.state === 'sleeping')
  const label = earlier
    ? 'Earlier result · revision ' + d.view
    : pending
      ? 'Awaiting review'
      : 'Standing question · ' + d.state
  const controls =
    d.state === 'stopped'
      ? ''
      : (d.state === 'paused'
          ? !d.current && d.revision
            ? ''
            : btn('standing:resume', 'Resume', 'Play')
          : btn('standing:pause', 'Pause', 'Pause')) + btn('standing:stop', 'Stop', 'Square')
  const active = d.history.find((x) => x.state === 'running')
  return (
    '<section class="return-panel"><div class="spread"><b>' +
    esc(label) +
    '</b>' +
    (earlier
      ? btn('open:' + d.current, 'Read revision ' + d.revision, 'ArrowRight', 'primary')
      : active && active.id !== r.id
        ? btn('open:' + active.id, 'View progress', 'ArrowRight')
        : '') +
    '</div>' +
    '<p>' +
    esc(d.reason) +
    '</p><details><summary>History and controls</summary><div class="actions">' +
    d.history
      .filter((x) => x.id !== r.id)
      .map((x) => btn('open:' + x.id, 'Revision ' + x.revision, 'History'))
      .join('') +
    controls +
    '</div><small>Local service online · ' +
    esc(d.settings.mode) +
    ' · offline · ' +
    d.settings.runSeconds +
    ' seconds per run · ' +
    d.settings.maxRevisions +
    ' revisions maximum</small>' +
    '<p class="sub">' +
    esc(d.settings.protocol.trigger) +
    ' · ' +
    (d.spent / 1000).toFixed(2) +
    ' s of work</p>' +
    d.rejected.map((x) => btn('open:' + x.run, esc(x.reason) + ' · excluded', 'History')).join('') +
    d.events
      .map(
        (x) =>
          '<p class="sub">' + esc(new Date(x.at).toLocaleString()) + ' · ' + esc(x.note) + '</p>',
      )
      .join('') +
    '</details></section>'
  )
}
async function updates() {
  const node = $('#continuity')
  if (!node || demo) return
  const { coverage: c, directives, connections } = await api('continuity')
  const active = directives.filter((d) => d.state !== 'stopped')
  const rows = active.map((d) => {
    const fresh = d.revision > Number(localStorage.getItem('revision-' + d.root) || 0)
    return btn(
      'open:' + (d.current || d.root),
      '<span><b>' +
        esc(d.question) +
        '</b><small>' +
        (fresh ? 'Updated · ' : '') +
        'Revision ' +
        d.revision +
        ' · ' +
        esc(d.state) +
        ' · ' +
        (fresh && d.revision > 1 ? esc(d.decision) + ' ' : '') +
        esc(d.reason) +
        '</small></span>',
      'History',
      'entry',
    )
  })
  node.innerHTML =
    '<div class="return-panel"><b>Since your last visit</b>' +
    (rows.join('') || '<p>No active questions. Choose Keep exploring to follow a question.</p>') +
    (connections.length
      ? detail(
          'Connections across Explorations',
          connections
            .slice(0, 4)
            .map((x) =>
              btn(
                'open:' + x.id,
                '<span>' + esc(x.question) + '<small>' + esc(x.reason) + '</small></span>',
                'History',
                'entry',
              ),
            )
            .join(''),
        )
      : '') +
    '<small>Local service online · ' +
    c.indexed +
    ' of ' +
    c.total +
    ' indexed · ' +
    c.pending +
    ' pending · ' +
    c.excluded +
    ' excluded · ' +
    c.failed +
    ' quarantined</small></div>'
}
function scopeFields(s) {
  if (demo || !s.text.includes(',')) return ''
  const [, role, batch, site, period, namespace, unit, version] = s.locator.split('|')
  return detail(
    'Connect records across Explorations',
    '<p>OpenExplora can infer matches from distinctive keys. For a series of corrections, use the same collection and key heading for related tables. A newer edition replaces the earlier measurement or condition. A correction changes only named values.</p>' +
      select('Table role', 'scope-role', role || 'none', [
        ['none', 'Infer relationships from evidence'],
        ['measure', 'Key, group, measurement'],
        ['condition', 'Key, condition'],
        ['patch', 'Key, corrected measurement'],
      ]) +
      '<div class="grid">' +
      [
        ['Batch', batch],
        ['Facility', site],
        ['Period', period],
        ['Key namespace', namespace],
        ['Measurement heading and unit', unit],
        ['Edition', version || 1],
      ]
        .map(([name, value], i) =>
          field(name, 'scope-' + i, value || '', i === 5 ? 'number' : 'text'),
        )
        .join('') +
      '</div>',
  )
}
let editionView
function editionPanel(data, request, open = false) {
  if (!data) return ''
  editionView = { request, data }
  const { prior, current: a, scope, then, cutoff, except, target } = data
  const reload = btn('edition-now', 'Recalculate today', 'History')
  if (data.blocked)
    return (
      '<section class="research-note"><strong>' +
      esc(scope) +
      '</strong><p>' +
      esc(data.blocked) +
      '</p>' +
      reload +
      '</section>'
    )
  const arithmetic = (v) =>
    v.groups.map((g) => esc(g.period) + ' · ' + esc(g.sum) + ' / ' + g.count).join(' → ')
  const row = (label, result) =>
    '<section><small>' +
    esc(label) +
    '</small><h3>' +
    esc(result?.title || 'No eligible measurements') +
    '</h3>' +
    (result?.result ? '<p>' + arithmetic(result.result) + '</p>' : '') +
    '</section>'
  const evidence = a.evidence
    .map(
      (e) =>
        '<li><b>' +
        esc(
          e.role === 'measurements'
            ? e.label
            : a.superseded.includes(e.id)
              ? 'Superseded · edition ' + e.version
              : 'Edition ' + e.version,
        ) +
        '</b><p>' +
        esc(e.excerpt) +
        '</p><small>' +
        esc(e.locator) +
        ' · known ' +
        esc(e.known.slice(0, 10)) +
        ' · ' +
        e.handles.length +
        (e.handles.length === 1 ? ' copy · ' : ' copies · ') +
        (e.origins.length ? esc(e.origins.join(', ')) : 'independence unknown') +
        '</small><div class="row">' +
        btn('edition-read:' + e.id, 'Inspect original') +
        btn('edition-except:' + e.id, 'Exclude this source') +
        '</div></li>',
    )
    .join('')
  return (
    '<details class="research-note edition-view" ' +
    (open ? 'open' : '') +
    '><summary>What changed? · ' +
    esc(scope) +
    ' · ' +
    esc(a.title) +
    '</summary><p>Effective ' +
    esc(target) +
    ' · ' +
    (cutoff ? 'known through ' + esc(cutoff.slice(0, 10)) : 'current Library') +
    (except ? ' · temporary exclusion' : '') +
    '</p><div class="edition-pair">' +
    row('As known then', prior) +
    row('Selected evidence', a) +
    '</div><div class="row">' +
    btn('edition-then', 'As known then') +
    reload +
    '</div><p>' +
    esc(
      a.reason ||
        (prior?.result && a.result && prior.result.include !== a.result.include
          ? 'The new edition ' +
            (a.result.include ? 'includes' : 'excludes') +
            ' provisional observations.'
          : 'The applicable rule determines which observations count.'),
    ) +
    ' ' +
    esc(a.needed) +
    '</p>' +
    a.alternatives
      .map(
        (v) =>
          '<p><b>' +
          (v.include ? 'Include' : 'Discard') +
          ' provisional</b> · ' +
          esc(v.title) +
          '<br>' +
          arithmetic(v) +
          '</p>',
      )
      .join('') +
    (a.flagged.length
      ? '<p>Provisional rows · ' +
        a.flagged
          .map((x) => esc(x.period + ' / ' + x.id + ' = ' + x.value + ' · line ' + x.line))
          .join(', ') +
        '</p>'
      : '') +
    '<ul>' +
    evidence +
    '</ul><small>Exclusions affect only this view. The original Exploration and its exports stay unchanged.</small></details>'
  )
}

function finished(r, s) {
  main.className = 'reading'
  main.innerHTML =
    '<div class="spread">' +
    btn('new', 'New', 'Plus', '') +
    '<div class="row">' +
    btn('outputs', 'Outputs', 'Download', 'primary') +
    btn('actions', 'Actions', 'Menu') +
    '</div>' +
    '</div>' +
    (r.parent
      ? '<div class="row">' +
        btn('parent', 'Parent Exploration', 'GitFork', '') +
        '<small id="changes"></small></div>'
      : '') +
    timeline(r) +
    editionPanel(current.dated, { id: r.id }) +
    (current.recall ? archiveCard(current.recall) : '') +
    story(s, current.pkg.challenge, !demo) +
    studyPanel(r) +
    (current.graph
      ? '<div class="record">' +
        (current.graph.prior
          ? '<p>Revised from <a href="#run/' +
            esc(current.graph.prior.id) +
            '">' +
            esc(current.graph.prior.decision || 'previous finding') +
            '</a></p>'
          : '') +
        (r.series && r.lineage?.inputs?.length
          ? '<p>' +
            esc(r.series.reason) +
            ' <a href="#run/' +
            esc(r.lineage.inputs.at(-1).run) +
            '">Open triggering evidence</a></p>'
          : '') +
        detail(
          'Evidence connections · ' + current.graph.origins + ' original groups',
          current.graph.descendants
            .map((id) => '<a href="#run/' + esc(id) + '">Open dependent finding</a>')
            .join(' ') + json(current.graph),
        ) +
        (r.plan.method === 'outlook' &&
        current.standing?.current === r.id &&
        current.standing.state !== 'stopped'
          ? btn('revise-series', 'Add corrected series', 'FilePlus')
          : '') +
        '</div>'
      : '') +
    deeperFinding(current.pkg) +
    (!demo && roleOf(r)
      ? '<div class="record">' +
        detail(
          'Review method' + (r.model?.ms ? ' · ' + (r.model.ms / 1000).toFixed(1) + ' s' : ''),
          '<p>' +
            esc(roleOf(r)) +
            '</p>' +
            (r.model?.output &&
            r.model.verdict !== 'rejected' &&
            !r.model.reading &&
            !r.model.attempts
              ? '<p>AI suggestion · ' +
                esc(r.model.output.hypothesis) +
                '</p><p>' +
                esc(r.model.output.challenge) +
                '</p>'
              : '') +
            (r.model?.support ? detail('Measurement helper', json(r.model.support)) : '') +
            (traceOf(r) ? detail('Recorded inputs and performance', json(traceOf(r))) : ''),
        ) +
        '</div>'
      : '') +
    (!demo && current.lesson
      ? '<div class="record">' +
        detail(
          'What this Exploration taught OpenExplora',
          '<p>' +
            esc(current.lesson.note) +
            '</p><p>Private record · ' +
            esc(current.lesson.state) +
            '</p>' +
            json(current.lesson.sequence) +
            btn('exclude-learning', 'Exclude from private learning', 'ShieldCheck'),
        ) +
        '</div>'
      : '') +
    (!demo && (r.assembly || r.lineage)
      ? '<div class="record actions">' +
        btn('assembly', 'Verify inputs', 'ShieldCheck') +
        (r.imported
          ? ''
          : (
              s.continuity?.links ||
              r.lineage.inputs.map((x) => ({ run: x.run, label: x.source.label }))
            )
              .filter((x) => x.run !== r.id)
              .map((x) => btn('open:' + x.run, esc(x.label), 'History'))
              .join('')) +
        '</div>'
      : '') +
    connections(current.connections) +
    (!demo && current.nearby?.length
      ? '<div class="record">' +
        detail(
          'Related Explorations · search leads only',
          current.nearby
            .map((x) =>
              btn(
                'open:' + x.run,
                esc(x.status) + ' · ' + esc(x.excerpt || x.run.slice(0, 8)),
                'History',
              ),
            )
            .join(''),
        ) +
        '</div>'
      : '') +
    '<div class="record"><div class="actions">' +
    (s.type === 'discovery' && !demo && s.protocol.contributes && s.passed && !r.imported
      ? btn('qualify-method', 'Test method for reuse', 'FlaskConical') +
        btn('forget-method', 'Forget method', 'RotateCcw')
      : '') +
    (s.type === 'research' && !demo
      ? (r.sources.length === initial.sources.length &&
        r.sources.every((x, i) => x.text === initial.sources[i].text)
          ? btn('update-record', 'Open the April correction', 'GitFork', 'primary')
          : '') +
        (s.analysis.missed?.length
          ? btn('learn', 'Test a reusable search rule', 'FlaskConical')
          : '') +
        (info.policy?.enabled ? btn('rollback', 'Roll back policy', 'RotateCcw') : '') +
        (current.watch?.hit
          ? btn('open:' + current.watch.hit, 'Inspect a related update', 'History')
          : current.watch
            ? '<small>Watching this register for new local records</small>'
            : '')
      : '') +
    (s.type === 'packing' && !demo
      ? btn(
          'two',
          r.plan.limit === 2 ? 'Remove item limit' : 'Try two items per box',
          'GitFork',
          'primary',
        )
      : '') +
    (demo ? btn('export', 'Continue on my Mac', 'Download') : btn('fork', 'Fork', 'GitFork')) +
    btn('replay', 'Replay', 'RotateCcw') +
    btn('verify', 'Verify', 'ShieldCheck') +
    btn('outputs', 'Outputs', 'Download') +
    '</div>' +
    detail(
      'Full Exploration record',
      '<div class="timeline">' +
        r.steps
          .map(
            (t) =>
              '<section><b>' +
              esc(t.observation) +
              '</b><p>' +
              esc(t.next) +
              '</p>' +
              detail('Calculation', json(t.artifact)) +
              '</section>',
          )
          .join('') +
        '</div>' +
        detail(
          'Sources and rules',
          json({
            sources: r.sources,
            rules: r.rules,
            plan: r.plan,
            environment: r.environment,
            model: r.model,
          }),
        ) +
        '<p>Revision ' +
        esc(r.revision) +
        '</p>',
    ) +
    '<small>' +
    esc(s.rights) +
    ' · ' +
    r.steps.length +
    ' observations · ' +
    r.steps.reduce((a, t) => a + t.usage.wallMs, 0) +
    ' ms</small></div>'
  showStudy(main, r, demo)
  bindPlayer()
  if (r.parent)
    api('runs/' + r.parent)
      .then(({ pkg }) => {
        if ($('#changes'))
          $('#changes').textContent =
            pkg.record.plan.limit !== r.plan.limit
              ? 'Item limit changed to ' + (r.plan.limit === 10 ? 'unlimited' : r.plan.limit)
              : pkg.record.plan.capacity !== r.plan.capacity
                ? 'Capacity changed to ' + r.plan.capacity + ' kg'
                : JSON.stringify(pkg.record.sources.map((z) => z.sha256)) !==
                    JSON.stringify(r.sources.map((z) => z.sha256))
                  ? 'Source snapshots changed'
                  : 'Original preserved'
      })
      .catch(() => {
        if ($('#changes')) $('#changes').textContent = 'Imported from ' + r.parent.slice(0, 8)
      })
  const key = location.hash.split('/')[2]
  if (key) inspect(key)
}
function inspect(id) {
  const s = current.pkg.story,
    e = s.exhibits.find((e) => e.id === id)
  if (!e) return
  modal(
    'Evidence',
    evidence(e, s) +
      btn('piece:' + id, 'Download with context', 'Download') +
      btn('permalink:' + id, 'Copy evidence link', 'Link'),
  )

  dialog.classList.add('inspection')
}
function renderRun() {
  const {
    pkg: { record: r },
    canEdit,
  } = current
  if (current.pkg.story && replay < 0) return finished(r, current.pkg.story)
  main.className = ''
  const steps = replay < 0 ? r.steps : r.steps.slice(0, replay + 1),
    last = steps.at(-1),
    done = last?.done
  const running = ['queued', 'waiting'].includes(r.status)
  const total = steps.reduce((a, s) => a + s.usage.wallMs, 0)
  const controls =
    canEdit && replay < 0
      ? (running
          ? btn('pause', 'Pause', 'Pause')
          : ['paused', 'failed'].includes(r.status)
            ? btn('resume', 'Resume', 'Play')
            : '') + (running || r.status === 'paused' ? btn('stop', 'Stop', 'Square') : '')
      : ''
  main.innerHTML =
    '<div class="stack"><div class="spread">' +
    btn('new', 'New Exploration', 'Plus', '') +
    '<span class="tag">' +
    visibility +
    ' · ' +
    (replay < 0 ? esc(r.status) : 'Replay') +
    '</span></div>' +
    '<h2>' +
    esc(r.question) +
    '</h2>' +
    (replay >= 0
      ? '<div class="spread">' +
        btn('prev', 'Previous', 'ArrowLeft') +
        '<span>Step ' +
        (replay + 1) +
        ' of ' +
        r.steps.length +
        '</span>' +
        btn('next', replay === r.steps.length - 1 ? 'End replay' : 'Next', 'ArrowRight') +
        '</div>'
      : '') +
    (r.parent
      ? '<div class="row">' +
        btn('parent', 'Parent Exploration', 'GitFork', '') +
        '<small id="changes"></small></div>'
      : '') +
    (r.problem
      ? '<div class="sub">' +
        esc(r.problem.baseline) +
        ' · ' +
        esc(r.rules[1]) +
        '<br>' +
        esc(r.problem.check) +
        '</div>'
      : '') +
    '<div class="card stack ' +
    (done ? 'result' : '') +
    '"><div class="tag">' +
    icon(done ? 'CircleCheck' : 'FlaskConical') +
    (done
      ? r.plan.method === 'packing'
        ? 'Independently checked'
        : 'Finding'
      : 'Latest observation') +
    '</div><h2>' +
    esc(last?.observation || 'Preparing the first test…') +
    '</h2><p><b>Next </b> ' +
    esc(r.reason || last?.next || r.rules[1]) +
    '</p>' +
    '<small>' +
    steps.length +
    ' observations · ' +
    (total / 1000).toFixed(3) +
    ' of ' +
    r.plan.seconds +
    ' s used' +
    (last?.artifact.count
      ? ' · ' +
        last.artifact.count.toLocaleString('en-US') +
        (r.plan.method === 'discovery' && steps[0].artifact.design.type === 'timing'
          ? ' schedules'
          : last.artifact.count === 1
            ? ' list'
            : ' lists') +
        ' checked'
      : '') +
    '</small>' +
    (!done
      ? '<progress value="' + total + '" max="' + r.plan.seconds * 1000 + '"></progress>'
      : '') +
    '<div class="actions">' +
    controls +
    (replay < 0
      ? btn('fork', running ? 'Redirect' : 'Fork', 'GitFork') +
        (steps.length
          ? btn('replay', 'Replay', 'RotateCcw') + btn('verify', 'Verify', 'ShieldCheck')
          : '')
      : '') +
    '</div></div>' +
    visualize(r, steps) +
    '<section class="card stack"><h3>Exploration history</h3><div class="timeline">' +
    steps
      .map(
        (s) =>
          '<section><b>' +
          esc(s.observation) +
          '</b><p class="sub">' +
          esc(s.next) +
          '</p>' +
          detail('See calculation', json(s.artifact)) +
          '</section>',
      )
      .join('') +
    '</div>' +
    detail(
      'Rules and source snapshots',
      json({
        plan: r.plan,
        rules: r.rules,
        sources: r.sources,
        model: r.model,
        revision: r.revision,
        environment: r.environment,
      }),
    ) +
    '</section>' +
    '<div class="actions">' +
    btn('report', 'Report', 'FileText') +
    btn('export', demo ? 'Continue on my Mac' : 'Export package', 'Download') +
    (demo ? '' : btn('share', 'Prepare public copy', 'Globe')) +
    '</div><small>Revision ' +
    esc(r.revision.slice(0, 12)) +
    ' · ' +
    esc(r.evaluator) +
    '</small></div>'
  if (r.parent)
    api('runs/' + r.parent)
      .then(({ pkg }) => {
        const p = pkg.record.plan
        if ($('#changes'))
          $('#changes').textContent =
            Object.keys(p)
              .filter((k) => String(p[k]) !== String(r.plan[k]))
              .map((k) =>
                k === 'weights'
                  ? 'Testing selected weights'
                  : k === 'limit'
                    ? 'Item limit changed to ' + (r.plan.limit === 10 ? 'unlimited' : r.plan.limit)
                    : k + ' changed from ' + p[k] + ' to ' + r.plan[k],
              )
              .join(' · ') || 'Linked branch'
      })
      .catch(() => {
        if ($('#changes')) $('#changes').textContent = 'External record · ' + r.parent.slice(0, 8)
      })
}
async function loadRun(id, first = false) {
  clearTimeout(poll)
  const data = await api('runs/' + id)
  if (location.hash.split('/')[1] !== id) return
  document.body.className = ''
  if (
    first ||
    data.pkg.sha256 !== current?.pkg.sha256 ||
    JSON.stringify(data.connections) !== JSON.stringify(current?.connections) ||
    JSON.stringify(data.standing) !== JSON.stringify(current?.standing)
  ) {
    if (data.standing?.current === id && !document.hidden)
      localStorage.setItem('revision-' + data.standing.root, data.standing.revision)
    current = data
    renderRun()
    if (first) {
      const seen = localStorage.getItem(id)
      if (seen !== null && data.pkg.record.steps.length > Number(seen))
        toast(
          'While you were away · ' +
            (data.pkg.record.steps.length - Number(seen)) +
            ' new observations',
        )
    }
    if (!document.hidden) localStorage.setItem(id, data.pkg.record.steps.length)
  }
  if (['queued', 'waiting'].includes(data.pkg.record.status))
    poll = setTimeout(() => loadRun(id).catch((e) => toast(e.message)), 350)
  else if (data.standing && data.standing.state !== 'stopped')
    poll = setTimeout(
      () => loadRun(id).catch((e) => toast(e.message)),
      data.standing.state === 'running' ? 600 : 8000,
    )
}
async function library() {
  modal(
    demo ? 'Public archive' : 'Library',
    (demo ? '' : '<div id="continuity"></div>') +
      '<input id="search" type="search" aria-label="Search Explorations" placeholder="Search questions and findings"><div id="entries"></div>' +
      (!demo ? btn('import', 'Import a package', 'Upload') : ''),
  )
  const refresh = async () => {
    const runs = await api('runs?q=' + encodeURIComponent($('#search').value))
    if ($('#entries'))
      $('#entries').innerHTML =
        runs
          .map((r) =>
            btn(
              'open:' + r.id,
              '<span><b>' +
                esc(r.question) +
                '</b><small>' +
                esc(r.status) +
                ' · ' +
                new Date(r.updated).toLocaleString() +
                '</small></span>' +
                icon('ChevronRight'),
              r.parent ? 'GitFork' : 'NotebookTabs',
              'entry',
            ),
          )
          .join('') || '<p>No matching Explorations yet.</p>'
  }
  await updates()
  $('#search').oninput = refresh
  await refresh()
}
function download(name, data) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
async function learningPanel() {
  info = await api('info')
  const s = info.learning
  if (!s) return
  const m = s.last
  const result = m?.details
  const outcome =
    m?.state === 'quarantined' && Number.isInteger(result?.probes)
      ? '<div class="notice"><b>Private ' +
        esc(result.role) +
        ' trial</b><p>' +
        Number(result.retained) +
        ' of ' +
        Number(result.probes) +
        ' held-out checks passed. ' +
        (result.gain === 0
          ? 'The score stayed the same.'
          : result.gain > 0
            ? Number(result.gain) + ' more passed.'
            : Number(-result.gain) + ' fewer passed.') +
        ' ' +
        (result.acceptedForReplay
          ? 'Kept for the next private trial.'
          : 'Rejected after a regression.') +
        ' Active weights are unchanged.</p></div>'
      : ''
  modal(
    'Local learning',
    '<div class="interpretation"><div><b>Plot review</b><span>' +
      esc(
        s.policy === 'baseline'
          ? 'Deterministic scan'
          : s.policy === 'base'
            ? 'Glimmer 1.5'
            : 'Glimmer + plot helper',
      ) +
      '</span></div><div><b>Worker</b><span>' +
      esc(s.busy) +
      '</span></div><div><b>Next action</b><span>' +
      esc(s.next) +
      '</span></div><div><b>Private examples</b><span>' +
      Number(s.counts.eligible || 0) +
      ' eligible · ' +
      Number(s.counts.used || 0) +
      ' used</span></div></div>' +
      (result?.feedback
        ? detail(
            'Learning across six-hour series',
            '<p>Last series held back for ' +
              result.feedback.probes +
              ' predictions. Lower scores are better. The next private trial keeps only updates that improve this series and preserve earlier checks.</p>' +
              ['Scaled value error', 'Direction score']
                .map(
                  (label, j) =>
                    '<p>' +
                    label +
                    ' · ' +
                    result.feedback.prior[j].toFixed(4) +
                    ' → ' +
                    result.feedback.candidate[j].toFixed(4) +
                    ' · ' +
                    (result.feedback.accepted[j] ? 'Retained for replay' : 'Earlier rule kept') +
                    '</p>',
                )
                .join(''),
          )
        : '') +
      (s.inspection ? detail('Inspection order · private trial', json(s.inspection)) : '') +
      (s.inquiry
        ? detail(
            'Private inspection trials',
            '<p>Three reviewed sets train a policy. A fourth tests it. Changes stay in local comparisons. Excluding a set clears its entire policy family.</p>' +
              s.inquiry.families
                .map(
                  (f) =>
                    '<p>' +
                    esc(f.kind) +
                    ' · ' +
                    f.n +
                    ' sets · ' +
                    f.windows +
                    ' trials' +
                    (f.latest
                      ? ' · recovery ' +
                        f.latest.prior.reward.toFixed(3) +
                        ' → ' +
                        f.latest.candidate.reward.toFixed(3) +
                        (f.latest.accepted ? ' · retained for replay' : ' · previous choice kept')
                      : '') +
                    '</p>',
                )
                .join('') +
              json(s.inquiry.families),
          )
        : '') +
      (s.research
        ? detail(
            'Research policy · ' + s.research.windows + ' shadow trials',
            '<p>' +
              s.research.examples +
              ' eligible snapshots. Trial choices stay separate from accepted findings.</p>' +
              (s.research.latest
                ? '<p>' +
                  (s.research.latest.accepted
                    ? 'Retained for shadow comparisons.'
                    : 'Earlier policy kept · ' + esc(s.research.latest.failures.join(', '))) +
                  '</p>'
                : '') +
              (s.research.latest?.ranking
                ? '<p>Finding evidence · ranking score ' +
                  s.research.latest.ranking.prior.toFixed(3) +
                  ' → ' +
                  s.research.latest.ranking.next.toFixed(3) +
                  ' on held-back sources. Higher is better.</p>'
                : '') +
              json(s.research.latest || {}),
          )
        : '') +
      '<h3>Local review</h3><p>Glimmer leads the review. Helpers can flag a second look. Independent checks decide what the evidence supports.</p>' +
      '<p>Measurement review · ' +
      (s.measurement === 'trial' ? 'Glimmer + measurement helper' : 'Glimmer alone') +
      '</p>' +
      '<p>Four distinct verified plots, measured pairs, annual series or six-hour series of one kind start a private trial. The latest example stays out of training. Imported and public work is excluded.</p>' +
      '<small>' +
      s.serviceMiB +
      ' MiB service RSS · ' +
      s.availableSeconds +
      ' seconds of daily compute left</small>' +
      (s.lastMessage ? '<p>' + esc(s.lastMessage) + '</p>' : '') +
      outcome +
      (m ? detail('Latest window · ' + esc(m.state), json(m.details)) : '') +
      '<p class="sub">Glimmer stays frozen. The plot and measurement helpers use synthetic examples. The value and direction specialists compare forecasts on public data. Private trials stay separate from all four active models.</p>' +
      (s.ready
        ? '<div class="actions">' +
          btn(
            'learning:' + (s.enabled ? 'pause' : 'enable'),
            s.enabled ? 'Pause private learning' : 'Enable private learning',
            'Sparkles',
            'primary',
          ) +
          btn('learning:base', 'Glimmer alone for plots', 'FlaskConical') +
          btn('learning:trial', 'Use plot helper', 'FlaskConical') +
          btn(
            'learning:' + (s.measurement === 'trial' ? 'unmeasure' : 'measure'),
            s.measurement === 'trial' ? 'Disable measurement helper' : 'Use measurement helper',
            'FlaskConical',
          ) +
          btn('learning:rollback', 'Restore baseline', 'RotateCcw') +
          '</div>'
        : '<p>Set up Glimmer in Local workspace to enable learning.</p>' +
          btn('settings', 'Open setup', 'Download')) +
      detail('Reading strategy · ' + esc(s.review.choice), json(s.review.arms)) +
      detail('Inspect the ledger', json(s.counts)) +
      btn('learning', 'Refresh status', 'RefreshCw'),
  )
}
function modelCredit(spec) {
  const source = 'https://huggingface.co/' + spec.repo
  const file = source + '/blob/' + spec.revision + '/'
  const link = (href, label) =>
    '<a target="_blank" rel="noreferrer noopener" href="' + esc(href) + '">' + esc(label) + '</a>'
  return (
    '<p class="model-credit">' +
    link(source + '/tree/' + spec.revision, spec.name) +
    ' by ' +
    esc(spec.author) +
    ' · ' +
    link(file + spec.licenseFile, spec.license) +
    '</p>' +
    '<p>Optional local text and image review for adults. AI can misread evidence or miss corrections. Check originals before relying on a result.</p>' +
    '<details class="model-terms"><summary>Model details and usage</summary><p>' +
    link(file + spec.usageFile, 'Meta’s usage policy') +
    ' covers model use. Use only material you have the right to process. Do not present generated output as human work or use this review to operate safety-critical equipment.</p>' +
    '<p>Requires Apple silicon, macOS 26.2 or later, uv and at least 24 GiB of memory. The checkpoint download is 17.95 GB. Allow a minute for a cold start.</p>' +
    '<small>' +
    esc(spec.variant) +
    ' · ' +
    esc(spec.runtime) +
    '<br>Source revision ' +
    esc(spec.revision) +
    '</small></details>'
  )
}
async function settings() {
  info = await api('info')
  if (demo)
    return modal(
      'Public demo',
      '<p>One public Exploration per browser session. Everyone can inspect the question, evidence extracts and results, including stopped or failed attempts. For a correction or removal, send the record ID to the host operator.</p>' +
        btn('library', 'Public archive', 'Library'),
    )
  const h = info.hardware,
    m = info.model
  modal(
    'Local workspace',
    btn('learning', 'Local learning', 'Sparkles') +
      '<p>Runs stay on this device. No telemetry. You can use the exact solvers without a model.</p><p class="sub">' +
      esc(h.cpu) +
      ' · ' +
      esc(h.platform) +
      ' · ' +
      h.ram +
      ' GB memory · ' +
      h.disk +
      ' GB free<br>' +
      esc(h.power) +
      '</p>' +
      modelCredit(m.spec) +
      '<small>' +
      (m.busy
        ? 'Working… ' + (m.bytes ? Math.round(m.bytes / 1e6) + ' MB' : '')
        : m.installed
          ? m.verified
            ? 'Verified · in memory'
            : 'Installed · verified on load'
          : 'Setup downloads the pinned runtime and weights.') +
      '</small><p class="error">' +
      esc(m.error) +
      '</p>' +
      (!m.busy
        ? '<div class="actions">' +
          btn('install', m.installed ? 'Check model' : 'Download or resume', 'Download') +
          (m.installed || m.bytes ? btn('uninstall', 'Remove weights', 'Trash2') : '') +
          '</div>'
        : '') +
      btn('settings', 'Refresh status', 'RefreshCw') +
      btn('close', 'Continue to workspace', 'ArrowRight', 'primary') +
      btn('import', 'Import Exploration', 'FolderOpen'),
  )
}
function go(id) {
  dialog.close()
  if (location.hash === '#run/' + id) route()
  else location.hash = 'run/' + id
}
function route() {
  clearTimeout(poll)
  dialog.close()
  replay = -1
  window.scrollTo(0, 0)
  if (/^#run\/[\da-f-]{36}(?:\/[a-z0-9-]+)?$/.test(location.hash))
    loadRun(location.hash.split('/')[1], true).catch((e) => {
      home()
      toast(e.message)
    })
  else home()
}
async function act(id) {
  const [action, x] = id.split(':'),
    i = Number(x),
    r = current?.pkg.record
  switch (action) {
    case 'edition-read': {
      const ref = await api('editions', { handle: i })
      modal(
        'Original evidence',
        '<p>' +
          esc(ref.source.label) +
          ' · ' +
          esc(ref.source.locator) +
          '</p><pre>' +
          esc(ref.source.text) +
          '</pre>' +
          btn('edition-back', 'Back to comparison'),
      )
      break
    }
    case 'edition-back':
    case 'edition-now':
    case 'edition-then':
    case 'edition-except': {
      if (!editionView) throw Error('Open the comparison again.')
      const { request, data } = editionView
      const options =
        action === 'edition-then'
          ? { historical: true }
          : action === 'edition-except'
            ? { except: i }
            : action === 'edition-back'
              ? { except: data.except, historical: data.historical }
              : {}
      const { dated } = await api('editions', {
        ...request,
        ...options,
        at: data.target,
        today: action === 'edition-now',
      })
      if (!dated) throw Error('This comparison is no longer available.')
      modal('Register history', editionPanel(dated, request, true))
      break
    }
    case 'archive-search':
    case 'from-originals':
    case 'plan-search':
    case 'trial-search': {
      const q =
        action === 'archive-search'
          ? question.trim()
          : ($('#directive')?.value || current?.pkg.record.question || question).trim()
      if (!q) throw Error('Enter the question you want to check against the Library.')
      if (action === 'archive-search' && sources.length)
        throw Error(
          'Start a new question to search the Library without replacing your attachments.',
        )
      if (action === 'archive-search') {
        const { dated } = await api('editions', { question: q })
        if (dated) return modal('Register history', editionPanel(dated, { question: q }, true))
      }
      const data = await api('memory', {
        question: q,
        raw: action === 'from-originals',
        plan: action === 'plan-search',
        trial: action === 'trial-search',
      })
      if (!data.items.length || data.blocked) {
        return modal(
          'More evidence needed',
          '<p>' +
            esc(data.reason) +
            '</p>' +
            data.items
              .map((x) =>
                detail(
                  esc(x.source.label),
                  '<p>' +
                    esc(x.source.text) +
                    '</p>' +
                    btn('hide-span:' + x.id, 'Exclude source from search'),
                ),
              )
              .join(''),
        )
      }
      dialog.close()
      const depth = archiveReview ? tierFor(plan, demo) : 'deep'
      archiveReview = data
      sources = data.items.map((x) => x.source)
      question = q
      plan = withDirection(
        { ...routePlan(q, sources), method: data.method, lesson: data.method === 'research' },
        depth,
        demo,
      )

      parent = null
      review()
      break
    }
    case 'hide-span':
      await api('memory', { action: 'exclude', id: x })
      home()
      toast('Source excluded from archive search. Existing records remain available.')
      break
    case 'build-prefix':
      if (!$('#allow-prefix')?.checked)
        throw Error('Confirm permission to train on the reviewed originals.')
      await api('memory', { action: 'train', authorized: true, key: archiveReview.key })
      toast('Private trial queued. Reopen Search Library to check its status.')
      break
    case 'close':
      dialog.close()
      break
    case 'new':
      location.hash = 'home'
      home()
      break
    case 'back':
      readPlan()
      if (archiveReview) {
        sources = []
        plan = null
      }
      home(false)
      break
    case 'library':
      await library()
      break
    case 'open':
      go(x)
      break
    case 'exclude-learning':
      await api('learning', { action: 'exclude', id: r.id })
      toast('Excluded. Related private candidates revoked.')
      await loadRun(r.id)
      break
    case 'learning':
      if (x) await api('learning', { action: x })
      await learningPanel()
      break
    case 'settings':
      await settings()
      break
    case 'help':
      modal(
        'How to explore',
        '<p>Ask a question or pick an example. OpenExplora chooses a check from your question and sources. Pick how far to explore. Check assumptions and source extracts before starting.</p><p>Open any calculation to see the data. Replay walks the saved timeline. Verify recomputes it. Fork keeps both versions.</p><small>Use ⌘ or Ctrl + Enter to review. Open Library to return to a run.</small>' +
          btn('benchmark', 'Test citation retrieval', 'FlaskConical') +
          covenantLink,
      )
      break
    case 'benchmark':
      home()
      question = 'Can a retrieval experiment preserve citations with fewer tokens?'
      plan = routePlan(question, [])
      review()
      break
    case 'all':
      modal(
        'Explore the examples',
        '<p class="sub">Open a question and edit the evidence before running it. Weather, air quality and annual series use public data. The archaeology, heat shield, marine biology, telescope and prosthetics studies are simulations. Each source opens for inspection before you start.</p><div>' +
          [
            ...featuredStudies.map((_, i) => featuredStart + i),
            ...fieldStudies.map((_, i) => studyStart + i),
            ...(demo ? [] : [12, 13, 14, 17, 18]),
            15,
            16,
            10,
            11,
            7,
            8,
            9,
            3,
            4,
            6,
            5,
            1,
            0,
            2,
          ]
            .map((j) => {
              const s = examples[j]
              return btn(
                'sample:' + j,
                '<span><b>' +
                  esc(s.subject || s.title) +
                  '</b><small>' +
                  esc(s.question) +
                  '</small></span>' +
                  icon('ChevronRight'),
                s.icon || 'FlaskConical',
                'entry',
              )
            })
            .join('') +
          '</div>',
      )
      break
    case 'study-next':
    case 'sample': {
      const next = action === 'study-next'
      const stage = next && studyStage(r)
      if (next && (demo || !stage || stage.followup || r.status !== 'complete')) return
      const study = next ? stage.study : featuredStudies[i - featuredStart]
      if (study) {
        // A public session can publish only one run. Start with the expanded evidence there.
        const input = studyInputs(study, next || (demo && study.art === 'amphora'))
        dialog.close()
        archiveReview = suggestedMode = glimmerPreference = null
        question = input.question
        sources = input.sources
        parent = next ? r.id : null
        plan = routePlan(question, sources)
        review()
        break
      }
      glimmerPreference = null
      suggestedMode = [12, 17].includes(i) ? 'keep' : null
      question = examples[i].question
      sources = structuredClone(examples[i].sources)
      parent = plan = null
      home(false)
      $('#question').focus()
      break
    }
    case 'attach':
      modal(
        'Add sources',
        '<p class="sub">Drop up to ten files or paste a screenshot. Review every extraction. For deleted posts or private pages, paste a permitted excerpt or export.</p>' +
          btn('files', 'Choose files', 'FilePlus') +
          (!demo && !sources.length
            ? btn('plot', 'Compare marks in a cropped plot or video', 'FlaskConical')
            : '') +
          btn('paste', 'Paste text or a public post', 'FileText') +
          (!demo
            ? btn('find', 'Search library or papers', 'Search') +
              btn('import', 'Import Exploration', 'FolderOpen')
            : btn('shared', 'Open a reviewed input file', 'Upload')),
      )
      break
    case 'find':
      modal(
        'Find sources',
        field('Search terms', 'terms', '') +
          btn('local-find', 'Search this library', 'Search') +
          '<small>External search sends only the terms you enter above to Crossref. Catalog entries are leads. Read and add a permitted original separately.</small>' +
          btn('external-find', 'Send these terms to Crossref', 'Globe') +
          '<div id="found"></div>',
      )
      break
    case 'local-find':
    case 'external-find': {
      const external = action === 'external-find'
      const results = await api(external ? 'catalog' : 'related', { query: $('#terms').value })
      if (!$('#found')) return
      searchResults = results
      $('#found').innerHTML =
        results
          .map((x, j) =>
            external
              ? '<p><a rel="noopener noreferrer" target="_blank" href="' +
                esc(x.url) +
                '">' +
                esc(x.title) +
                '</a><br><small>' +
                esc(x.doi) +
                ' · ' +
                esc(x.year || 'Undated') +
                '</small></p>'
              : btn(
                  'select-hit:' + j,
                  '<span>' +
                    esc(x.source.label) +
                    '<small>' +
                    esc(x.source.text.slice(0, 110)) +
                    '</small></span>',
                  'Plus',
                  'entry',
                ),
          )
          .join('') || '<p>No matches. Try an identifier from the original.</p>'
      break
    }
    case 'select-hit':
      if (sources.length >= 10) throw Error('Ten sources per Exploration')
      sources.push(structuredClone(searchResults[i].source))
      plan = null
      dialog.close()
      chips()
      break
    case 'paste':
      dialog.close()
      sources.push({ label: 'Pasted excerpt', kind: 'Text', text: '', locator: 'Passage 1' })
      chips()
      edit(sources.length - 1)
      break
    case 'plot':
      dialog.close()
      filePicker(loadPlot, 'image/png,image/jpeg,image/webp,video/mp4,video/webm')
      break
    case 'files':
      dialog.close()
      filePicker(add, '', true)
      break
    case 'source':
      readPlan()
      edit(i)
      break
    case 'save': {
      const s = sources[i]
      s.label = $('#label').value
      s.locator = $('#locator').value
      if ($('#scope-role')) {
        const role = $('#scope-role').value
        if (role !== 'none') {
          const parts = Array.from({ length: 6 }, (_, j) => $('#scope-' + j).value.trim())
          if (!parts.every((x) => x && !/[|,]/.test(x)))
            throw Error('Fill every collection field without commas or pipes.')
          s.locator = ['OE1', role, ...parts].join('|')
        } else if (s.locator.startsWith('OE1|')) s.locator = 'Reviewed table'
      }
      if (s.text !== $('#extract').value) s.kind = 'User edited'
      s.text = $('#extract').value
      s.error = ''
      dialog.close()
      if ($('#directive')) {
        reconsider()
        review()
      } else plan = null
      chips()
      break
    }
    case 'replace':
      dialog.close()
      filePicker((files) => add(files, i))
      break
    case 'retry':
      dialog.close()
      await add([sources[i].file], i)
      break
    case 'remove':
      dialog.close()
      sources.splice(i, 1)
      if ($('#directive')) {
        reconsider()
        review()
      } else plan = null
      chips()
      break
    case 'stamp':
      $('#locator').value = $('#media').currentTime.toFixed(2) + ' s'
      break
    case 'crop': {
      const m = $('#media'),
        w = m.videoWidth || m.naturalWidth,
        h = m.videoHeight || m.naturalHeight
      const [a, b, c, d] = [0, 1, 2, 3].map(
        (j) => Math.max(0, Math.min(100, +$('#crop' + j).value)) / 100,
      )
      if (!w || !c || !d || a + c > 1 || b + d > 1) throw Error('Choose a region within the frame.')
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(w * c, 1800)
      canvas.height = (h * d * canvas.width) / (w * c)
      canvas
        .getContext('2d')
        .drawImage(m, w * a, h * b, w * c, h * d, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise((ok) => canvas.toBlob(ok))
      $('#locator').value =
        (m.videoWidth ? m.currentTime.toFixed(2) + ' s · ' : '') +
        'region ' +
        [a, b, c, d].map((t) => Math.round(100 * t) + '%').join(', ')
      if (!demo) $('#extract').value = (await api('ocr', blob)).text
      break
    }
    case 'record': {
      if (recorder?.state === 'recording') {
        recorder.stop()
        break
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks = []
      recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (e) => chunks.push(e.data)
      const button = $('[data-do=record]')
      button.innerHTML = icon('Square') + ' Stop'
      button.classList.add('on')
      const mic = recorder,
        tracks = stream
      mic.onstop = () => {
        tracks.getTracks().forEach((t) => t.stop())
        button.innerHTML = icon('Mic')
        button.classList.remove('on')
        add([new File(chunks, 'Voice note', { type: mic.mimeType })])
      }
      mic.start()
      setTimeout(() => {
        if (mic.state === 'recording') mic.stop()
      }, 120000)
      break
    }
    case 'skiplinks':
      plan = routePlan(question, sources)
      dialog.close()
      return act('explore')
    case 'link': {
      const url = question.match(/https?:\/\/[^\s]+/g)[i]
      const articles = await api('link', { url })
      if (!articles.length || !articles[0])
        throw Error('No public text found. Paste an excerpt instead.')
      modal(
        'Choose passages',
        '<p class="sub">Partial page text · select the posts or passages you need.</p>' +
          articles
            .map(
              (text, j) =>
                '<label class="row"><input type="checkbox" name="article" value="' +
                j +
                '" ' +
                (j === 0 ? 'checked' : '') +
                '>' +
                esc(text.slice(0, 240)) +
                '</label>',
            )
            .join('') +
          '<button id="keep" class="primary">Add selected</button>',
      )
      $('#keep').onclick = () => {
        for (const el of dialog.querySelectorAll('input:checked'))
          if (sources.length < 10)
            sources.push({
              label: new URL(url).hostname + ' · ' + (+el.value + 1),
              text: articles[+el.value],
              kind: 'Web extract',
              locator: url,
            })
        dialog.close()
        chips()
      }
      break
    }
    case 'explore': {
      if (recorder?.state === 'recording') throw Error('Stop the recording to review it first.')
      if (sources.some((s) => s.busy)) throw Error('Wait for source processing.')
      const links = question.match(/https?:\/\/[^\s]+/g) || []
      if (
        !demo &&
        links.length &&
        !links.every((url) => sources.some((s) => s.locator === url)) &&
        !plan
      ) {
        return modal(
          'Review external links',
          '<p>Loading contacts the selected site from this device. Only public HTTPS text is supported. For unavailable or restricted posts, paste a permitted excerpt.</p>' +
            links
              .slice(0, 10)
              .map((url, j) =>
                btn('link:' + j, '<span class="clip">' + esc(url) + '</span>', 'Link'),
              )
              .join('') +
            btn('paste', 'Paste an excerpt', 'FileText') +
            btn('skiplinks', 'Continue with current evidence', 'ArrowRight'),
        )
      }
      if (!question.trim() && !sources.length) {
        $('#question').focus()
        throw Error('Enter a question or choose an example.')
      }
      if (!question.trim()) question = 'What do these sources establish?'
      if (sources.some((s) => !s.text.trim())) return edit(sources.findIndex((s) => !s.text.trim()))
      if (!plan) {
        plan = routePlan(question, sources)
        if (!demo && suggestedMode) plan.mode = suggestedMode
      }
      review()
      break
    }
    case 'preview':
      modal(
        'Publication preview',
        '<p>The archive will include these inputs, all resulting steps and the runtime revision. Check every field for identifying information.</p>' +
          json(payload()) +
          '<label class="row"><input type="checkbox" id="consent">I cleared this material for public reuse and want to publish it.</label>' +
          primary('run', 'Publish and run'),
      )
      break
    case 'cancel-review':
      await api('model', {
        action: 'cancel',
        ticket: document.querySelector('#cancel-review').dataset.ticket,
      })
      break
    case 'run': {
      const input = payload()
      if (demo && !$('#consent')?.checked) throw Error('Public consent required.')
      const glimmer = !!$('#glimmer')?.checked
      const ticket = crypto.randomUUID()
      const slot = $('#review-assist')
      const reviewing =
        glimmer ||
        (input.plan.method === 'figure' &&
          info.model?.installed &&
          info.learning?.policy !== 'baseline')
      const pending = document.createElement('div')
      if (reviewing) {
        pending.id = 'cancel-review'
        pending.dataset.ticket = ticket
        pending.innerHTML =
          '<span role="status">Reviewing locally…</span>' +
          btn('cancel-review', 'Skip AI review', 'X')
        slot.after(pending)
        slot.hidden = true
      }
      let data
      try {
        data = await api('run', {
          ...input,
          consent: demo,
          glimmer,
          ticket,
          region:
            input.plan.method === 'figure' && $('#color-review')?.checked
              ? sources[0]?.region
              : undefined,
          auto: !archiveReview && !parent,
        })
      } finally {
        pending.remove()
        slot.hidden = false
      }
      go(data.id)
      break
    }
    case 'revise-series':
      modal(
        'Add corrected series',
        '<p>Replace the values that changed. Keep the units and dates. A new local Exploration will check the correction and wake this standing question.</p>' +
          area('Revised observations', 'revised-series', r.sources[0].text, 9) +
          btn('submit-series', 'Check revision', 'Check'),
      )
      break
    case 'submit-series': {
      const q = 'Check a corrected forecast series against its last reading.'
      const revised = [
        {
          text: $('#revised-series').value.trim(),
          kind: 'Correction',
          locator: 'Series revision ' + r.sources[0].sha256,
          label: 'Corrected observations',
        },
      ]
      const data = await api('run', {
        question: q,
        plan: { ...routePlan(q, revised), method: 'outlook', brief: true, mode: 'once' },
        sources: revised,
        auto: true,
        revisionOf: r.id,
      })
      go(data.id)
      break
    }
    case 'pause':
    case 'stop':
    case 'resume':
      await api('control', { id: r.id, action })
      await loadRun(r.id)
      break
    case 'parent':
      go(r.parent)
      break
    case 'recall': {
      readPlan()
      const { recipe } = await api('recipe', {
        action: 'recall',
        role: sources[0]?.text.startsWith('Packing 6') ? 'packing' : 'timing',
      })
      if (!recipe) return toast('No qualified method for this experiment.')
      if (!sources.some((s) => s.text === recipe.source.text)) {
        if (sources.length >= 10) throw Error('Remove one source to add a previous observation.')
        sources.push(recipe.source)
      }
      plan.match = 'full'
      review()
      modal(
        'Review the prior observation',
        '<p>' +
          esc(recipe.method) +
          ' ' +
          esc(recipe.limit) +
          ' ' +
          esc(recipe.cheapest) +
          '</p><p>The original observation is in the draft. Remove it to compare without that observation.</p>' +
          json(recipe.source),
      )
      break
    }
    case 'qualify-method': {
      const t = await api('recipe', { id: r.id, action: 'qualify' })
      modal(
        t.accepted ? 'Method saved for 30 days' : 'Method held back',
        '<p>' +
          esc(t.method) +
          ' ' +
          esc(t.limit) +
          '</p><p>' +
          t.cases.filter((x) => x.trial).length +
          ' of three additional groups passed. ' +
          t.negatives.reduce((a, b) => a + b, 0) +
          ' false matches on two controls.</p>' +
          detail('Inspect comparisons', json(t)),
      )
      break
    }
    case 'forget-method':
      await api('recipe', { id: r.id, action: 'rollback' })
      toast('Method removed from local suggestions.')
      break
    case 'learn':
    case 'rollback': {
      info.policy = await api('lesson', { id: r.id, action })
      const trial = info.policy.details.trial
      renderRun()
      modal(
        'Local search policy',
        '<p>' +
          esc(info.policy.details.condition) +
          '</p><p>' +
          trial.passed +
          ' of ' +
          trial.cases.length +
          ' checks passed. ' +
          trial.gain +
          ' additional comparisons were resolved. The rule that drops all zeros was rejected.</p><p>' +
          esc(info.policy.state) +
          ' · expires ' +
          esc(new Date(info.policy.expires).toLocaleDateString()) +
          '</p>' +
          detail('Qualification cases', json(info.policy.details)) +
          (info.policy.enabled ? btn('rollback', 'Roll back policy', 'RotateCcw') : '') +
          btn('sample:9', 'Try a different site', 'ArrowRight'),
      )
      break
    }
    case 'update-record':
    case 'fork':
    case 'variant':
    case 'two': {
      clearTimeout(poll)
      archiveReview = null
      glimmerPreference = null
      question = r.question
      plan = structuredClone(r.plan)
      delete plan.suggestions
      sources = structuredClone(r.sources)
      if (r.assembly || r.lineage) plan.mode = 'once'
      parent = r.id
      if (action === 'update-record') sources.push(structuredClone(correction))
      if (action === 'variant') {
        const change = current.pkg.challenge.rows[i].variant
        if (change.omit) {
          const src = sources[change.source - 1]
          src.text = src.text
            .trim()
            .split('\n')
            .filter((_, j) => j + 1 !== change.omit)
            .join('\n')
          src.locator = src.locator.slice(0, 240) + ' · omitted original row ' + change.omit
          src.kind = 'User edited'
          delete src.sha256
        } else {
          Object.assign(plan, change, { weights: current.pkg.story.weights })
          question =
            'Does heaviest first reach the minimum for ' +
            plan.weights.join(', ') +
            ' in ' +
            plan.capacity +
            ' kg boxes' +
            (plan.limit === 10 ? '?' : ' with at most ' + plan.limit + ' items per box?')
        }
      }
      if (action === 'two') {
        plan.weights = r.steps.find((s) => s.artifact.witness).artifact.witness.list
        plan.limit = plan.limit === 2 ? 10 : 2
        question =
          'Does heaviest first use the fewest boxes for ' +
          plan.weights.join(', ') +
          ' kg ' +
          (plan.limit === 2 ? 'with at most two items per box?' : 'without an item limit?')
      }
      review()
      window.scrollTo(0, 0)
      break
    }
    case 'replay':
      replay = 0
      renderRun()
      break
    case 'prev':
      replay = Math.max(0, replay - 1)
      renderRun()
      break
    case 'next':
      replay = replay + 1 === r.steps.length ? -1 : replay + 1
      renderRun()
      break
    case 'assembly': {
      const v = await api('assembly', { id: r.id })
      toast(
        'Rebuilt ' +
          v.rows +
          ' rows from ' +
          v.inputs +
          ' source editions.' +
          (v.live === null ? ' Embedded evidence only.' : ' Archive references verified.'),
      )
      break
    }
    case 'standing':
      await api('directive', { id: r.id, action: x })
      await loadRun(r.id, true)
      break
    case 'verify': {
      const v = await api('verify', { id: r.id })
      toast(
        'Verified ' +
          v.verified +
          ' observations' +
          (v.cases ? ' and ' + v.cases + ' lists.' : '.'),
      )
      break
    }
    case 'decision':
      await api('verify', { id: r.id })
      download(
        'OpenExplora-decision.json',
        JSON.stringify(current.pkg.story.decision, null, 2) + '\n',
      )
      break
    case 'outputs': {
      const { story: s, challenge: c } = current.pkg
      const choice = (id, title, description) =>
        '<button class="publication" data-do="' +
        id +
        '"><span><strong>' +
        title +
        '</strong><small>' +
        description +
        '</small></span>' +
        icon('Download') +
        '</button>'
      modal(
        'Exploration outputs',
        '<div class="editions"><p class="edition-title">' +
          esc(s.title) +
          '</p><small>' +
          esc(s.visibility) +
          ' · ' +
          esc(s.rights) +
          '</small>' +
          (s.type === 'inquiry'
            ? choice(
                'reviewSheet',
                'Review sheet · CSV',
                'Fill in missing outcomes and explore again',
              ) + choice('inspections', 'Inspection order · CSV', 'Trace every check and score')
            : '') +
          (s.decision
            ? choice(
                'decision',
                'Use the ' + esc(s.decision.artifact.type) + ' · JSON',
                'Decision, conditions and next test for this revision',
              )
            : '') +
          choice(
            'bundle',
            'Evidence package · ZIP',
            'Complete run, exhibits, all editions and a replay checker',
          ) +
          choice(
            'html',
            'Offline report · HTML',
            'Read the result and inspect the evidence without a connection',
          ) +
          choice(
            'draft',
            'Final draft · Markdown',
            'Edit the argument, calculations and source notes',
          ) +
          choice(
            'figure',
            'Editable figure · SVG',
            c ? esc(c.question) : 'Finding, limitation and next test',
          ) +
          (c
            ? choice(
                'trials',
                'Sensitivity table · CSV',
                c.rows.length + ' comparisons with supporting calculations',
              )
            : '') +
          (s.type === 'discovery'
            ? choice(
                'prediction',
                'Frozen predictions · JSON',
                'Dated plans, rival forecasts, exclusions and checksums',
              ) +
              (s.rows
                ? choice(
                    'paired',
                    'Paired results · CSV',
                    'Compare both rules inside and outside each weight group',
                  )
                : s.schedules
                  ? choice(
                      'detection',
                      'Detection results · CSV',
                      'Read offsets, drift and distinct starts',
                    )
                  : '')
            : '') +
          choice('export', 'Replay record · JSON', 'Reopen this Exploration in OpenExplora') +
          '</div><small>Downloads stay on this device. The ZIP and JSON include every submitted extract. Review before sharing.</small>',
      )
      break
    }
    case 'bundle': {
      const pkg = current.pkg
      await api('verify', { id: r.id })
      const { dossier } = await import('./dossier.js')
      download('OpenExplora-' + r.id + '.zip', await dossier(pkg, await api('checker')))
      break
    }
    case 'reviewSheet':
    case 'inspections':
    case 'draft':
    case 'trials':
    case 'prediction':
    case 'detection':
    case 'paired':
    case 'figure': {
      const { documents } = await import('./outputs.js')
      const file = {
        reviewSheet: 'review.csv',
        inspections: 'inspections.csv',
        prediction: 'prediction.json',
        paired: 'paired.csv',
        detection: 'detection.csv',
        draft: 'finding.md',
        trials: 'sensitivity.csv',
        figure: 'comparison.svg',
      }[action]
      download(r.id + '-' + file, documents(current.pkg)[file])
      break
    }
    case 'actions':
      modal(
        'Exploration actions',
        '<div class="actions">' +
          btn('html', 'Offline report', 'FileText') +
          btn('print', 'Print', 'BookOpen') +
          btn('export', demo ? 'Continue on my Mac' : 'JSON package', 'Download') +
          (demo ? '' : btn('share', 'Prepare public copy', 'Globe')) +
          '</div>' +
          btn('history', 'Full record', 'History'),
      )
      break
    case 'history':
      dialog.close()
      $('.record details').open = true
      $('.record').scrollIntoView()
      break
    case 'print':
      dialog.close()
      window.print()
      break
    case 'permalink':
      await navigator.clipboard.writeText(location.origin + '/#run/' + r.id + '/' + x)
      toast('Link copied')
      break
    case 'piece':
    case 'html': {
      const s = current.pkg.story
      download(
        r.id + (x ? '-' + x : '') + '.html',
        await report(s, r, x ? s.exhibits.find((e) => e.id === x) : null, current.pkg.challenge),
      )
      break
    }
    case 'report':
      download(
        r.id + '.txt',
        [
          r.question,
          r.status,
          ...r.rules,
          ...r.steps.map((s) => s.observation + ' ' + s.next + '\n' + JSON.stringify(s.artifact)),
          ...r.sources.map((s) => s.label + ' ' + s.locator + '\n' + s.text),
          r.revision,
        ].join('\n\n'),
      )
      break
    case 'export':
      download(r.id + '.json', JSON.stringify(current.pkg, null, 2))
      break
    case 'shared':
      filePicker(async ([f]) => {
        if (f.size > 500000) throw Error('File too large')
        const d = JSON.parse(await f.text())
        question = String(d.question)
        sources = d.sources.map((s) => ({
          label: String(s.label),
          text: String(s.text),
          kind: String(s.kind),
          locator: String(s.locator),
        }))
        plan = { ...routePlan(question, sources), mode: 'once', seconds: 60 }
        if (!Object.hasOwn(methods, plan.method)) throw Error('Unknown test')
        parent = null
        dialog.close()
        review()
      }, '.json')
      break
    case 'share':
      modal(
        'Prepare public copy',
        '<p>Edit the question and extracts below. This creates a separate input file for a new public run. Private history and model prompts stay here.</p>' +
          area(
            'Outgoing JSON',
            'outgoing',
            JSON.stringify(
              {
                question: r.question,
                plan: {
                  ...r.plan,
                  study: undefined,
                  focus: undefined,
                  planner: undefined,
                  depth: undefined,
                  lesson: undefined,
                  suggestions: undefined,
                  mode: 'once',
                },
                sources: r.sources.map(({ text, kind, locator }, i) => ({
                  text,
                  kind,
                  locator:
                    r.assembly ||
                    r.lineage ||
                    locator.startsWith('Series revision ') ||
                    locator.startsWith('OE1|')
                      ? 'Reviewed extract'
                      : locator,
                  label: 'Source ' + (i + 1),
                })),
              },
              null,
              2,
            ),
            10,
          ) +
          btn('copyfile', 'Download reviewed copy', 'Download'),
      )
      break
    case 'copyfile':
      download('openexplora-input.json', JSON.stringify(JSON.parse($('#outgoing').value), null, 2))
      dialog.close()
      break
    case 'import':
      filePicker(async ([file]) => {
        if (file.size > 5e6) throw Error('Package too large')
        const pkg = JSON.parse(await file.text())
        go((await api('import', pkg)).id)
      }, '.json')
      break
    case 'install':
    case 'uninstall':
      await api('model', { action: action === 'install' ? 'install' : 'remove' })
      await settings()
      break
  }
}
document.addEventListener('click', async (e) => {
  const link = e.target.closest('[data-evidence]')
  if (link) {
    e.preventDefault()
    inspect(link.dataset.evidence)
    return
  }
  const button = e.target.closest('[data-do]')
  if (!button) return
  button.disabled = true
  try {
    await act(button.dataset.do)
  } catch (e) {
    toast(e.message)
  } finally {
    button.disabled = false
  }
})
for (const event of ['focusin', 'mouseover'])
  document.addEventListener(event, (e) =>
    document
      .querySelectorAll('[data-item]')
      .forEach((el) => el.classList.toggle('active', el.dataset.item === e.target.dataset.item)),
  )
document.addEventListener('paste', (e) => {
  if ($('#question') && e.clipboardData.files.length) {
    e.preventDefault()
    add([...e.clipboardData.files])
  }
})
document.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('drag')
}
document.ondragleave = () => document.body.classList.remove('drag')
document.ondrop = (e) => {
  e.preventDefault()
  document.body.classList.remove('drag')
  if ($('#question')) add([...e.dataTransfer.files])
}
$('.logo').onclick = (e) => {
  if (location.hash === '#home') {
    e.preventDefault()
    home()
  }
}
window.onhashchange = route
route()
if (!demo && info.firstRun) {
  modal(
    'What would you like to solve?',
    '<p>Describe what happens today and what you want to improve. You can also start with a question. OpenExplora works locally and shows how to check its conclusions.</p><p>Models are optional. Review evidence and constraints before starting.</p>' +
      primary('close', 'Start exploring'),
  )
  api('onboard', {}).catch((e) => toast(e.message))
}
