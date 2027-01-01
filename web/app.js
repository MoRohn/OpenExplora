import { measurementPlan } from './measurements.js'
import { displayStory } from './research-report.js'
import { safety, messages } from './safety.js'
import { investigate, researchBrief, researchPlan } from './research-review.js'
import { searchTerms, sourceURL } from './source-search.js'
import { learningScores, assemblyReceipt, caseUnit, verificationReceipt } from './metrics.js'
import { fieldDesk, studySource, studyQuestion } from './field-desk.js'
import { roleOf, traceOf } from './provenance.js'
import { directions, tierFor, withDirection, routePlan, guidance, directionNote } from './guide.js'
import { coverageNotice, featuredStudies, studyInputs, studyStage } from './featured-studies.js'
import { showStudy, studyPrompt } from './study-view.js'
import { fieldStudies } from './field-studies.js'
import { stages } from './continuous-fixtures.js'
import { cadence, discrepancy } from './discovery-fixtures.js'
import { initial, revised, transfer, correction } from './research-fixtures.js'
import {
  previewReport,
  briefHTML,
  studyPanel,
  story,
  report,
  bindPlayer,
  evidence,
} from './exhibit.js'
import paths from './vendor/icons.js'
import { samples, methods, problemFor, prepared, seoulEvidence } from './plans.js'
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
function readerState() {
  const lite = info.readerMode === 'lite'
  const active = lite ? info.lite : info.model
  return {
    active,
    name: lite ? 'Gemma 4 E4B' : 'Glimmer',
    lite,
    ready: active?.installed && !active?.busy && (lite || info.hardware?.device?.capable),
  }
}
function readerBar() {
  const { active, name, lite, ready } = readerState()
  return (
    '<div class="reader-bar">' +
    btn(
      'settings',
      esc(
        ready
          ? name + (info.edition ? '' : ' · Local reader')
          : active?.busy
            ? 'Setting up ' + name
            : !lite && info.hardware?.device?.reason
              ? 'Core tools · Reader options'
              : 'Set up ' + name,
      ),
      'Sparkles',
      '',
    ) +
    '</div>'
  )
}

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
// Keep feedback and the return target outside content that gets replaced by polling.
function screenTitle(label) {
  document.title =
    label + ' · ' + (!demo && info.readerMode === 'lite' ? 'OpenExplora Lite' : 'OpenExplora')
}
function enterScreen(label, target = main) {
  screenTitle(label)
  if (dialog.open) return
  if (target.tabIndex < 0) target.tabIndex = -1
  target.focus({ preventScroll: true })
}
function invalid(field, message) {
  if (field.hasAttribute('aria-invalid')) return field.focus()
  field.setAttribute('aria-invalid', 'true')
  const note = dialog.open ? $('#message') : document.createElement('div')
  if (!dialog.open) {
    note.id = 'field-error'
    note.className = 'error'
    note.setAttribute('role', 'alert')
    $('#field-error')?.remove()
    field.closest('.review-question, .composer, label')?.after(note)
  }
  const previous = field.getAttribute('aria-describedby')
  field.setAttribute('aria-describedby', [previous, note.id].filter(Boolean).join(' '))
  note.textContent = message
  field.focus()
  field.addEventListener(
    'input',
    () => {
      field.removeAttribute('aria-invalid')
      if (previous) field.setAttribute('aria-describedby', previous)
      else field.removeAttribute('aria-describedby')
      if (note.id === 'message') note.textContent = ''
      else note.remove()
    },
    { once: true },
  )
}
function toast(s) {
  const el = dialog.open ? $('#message') : $('#toast')
  el.textContent = s
  clearTimeout(toastTimer)
  if (dialog.open && $('#consent')) {
    el.tabIndex = -1
    el.focus()
    return
  }
  toastTimer = setTimeout(() => {
    el.textContent = ''
  }, 5200)
}
function safetyNotice(kind) {
  modal(
    kind === 'support' ? 'Support is available' : 'Exploration paused',
    '<p role="alert">' +
      esc(messages[kind]) +
      '</p><p>Try a question about prevention or getting support. Avoid sharing personal details.</p>',
  )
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
  if (res.status === 503 && res.headers.has('Retry-After'))
    throw Error('The public queue is full. Keep this preview open and try again in one minute.')
  if (data.safety && Object.hasOwn(messages, data.safety)) safetyNotice(data.safety)
  if (!res.ok) throw Error(data.error)
  return data
}
const { demo } = (info = await api('info'))
const visibility = demo ? 'Public web' : 'Local only'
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
function syncWordmark() {
  const lite = !demo && info.readerMode === 'lite'
  const logo = $('.logo')
  logo.querySelector('.lite-mark')?.remove()
  if (lite) logo.insertAdjacentHTML('beforeend', '<span class="lite-mark">Lite</span>')
  document.title =
    (location.hash === '#demo' ? 'Demo · ' : '') + (lite ? 'OpenExplora Lite' : 'OpenExplora')
}
syncWordmark()
$('.library').setAttribute('aria-label', demo ? 'Public archive' : 'Library')
function modal(title, content) {
  dialog.classList.remove('inspection')
  dialog.setAttribute('aria-labelledby', 'dialog-title')
  dialog.innerHTML =
    '<div class="stack"><div class="spread"><h2 id="dialog-title">' +
    title +
    '</h2>' +
    round('close', 'Close', 'X') +
    '</div>' +
    content +
    '<div id="message" class="error" role="alert"></div></div>'
  if ($('#publication-notice')) dialog.setAttribute('aria-describedby', 'publication-notice')
  else dialog.removeAttribute('aria-describedby')
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
  else dialog.querySelector('[data-do=close]').focus({ preventScroll: true })
}
const desk = fieldDesk({ btn, primary, esc, detail, json, area, demo, info, readerState, icon })
let publication = null
function lookupTerms(q, p, inputs) {
  return !archiveReview && p.method === 'evidence' && !inputs.length ? searchTerms(q) : ''
}
const searchCache = new Map()
async function collectSources(input) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const quick = input.plan.depth === 'focused'
  const start = performance.now()
  modal(
    quick ? 'Quick check' : 'Deep dive',
    '<section class="research-progress" id="search-progress">' +
      '<div class="research-clock"><strong role="timer">0:00</strong> elapsed · ' +
      (quick ? 'about 2½ minutes' : 'about 5 minutes') +
      '</div>' +
      '<progress aria-label="Searches completed" value="0" max="1"></progress>' +
      '<p role="status"></p><p class="research-query"></p>' +
      '<p class="research-count"></p><p class="research-top"></p>' +
      '<small>Keep this tab open. ' +
      (demo
        ? 'Review the findings before you publish.'
        : 'Your results will stay in your Library.') +
      '</small></section>' +
      btn('close', 'Cancel search'),
  )
  const progress = $('#search-progress')
  dialog.addEventListener('close', cancel)
  const timer = setInterval(() => {
    const seconds = Math.floor((performance.now() - start) / 1000)
    progress.querySelector('[role=timer]').textContent =
      Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  }, 500)
  const update = ({
    round,
    total,
    task,
    phrase,
    checked,
    matched,
    done,
    top,
    failed,
    paused,
    dataset,
    observations,
  }) => {
    const bar = progress.querySelector('progress')
    bar.max = total
    bar.value = round - Number(!done)
    progress.querySelector('[role=status]').textContent =
      'Round ' + round + ' of ' + total + ' · ' + task
    progress.querySelector('.research-query').textContent = '“' + phrase + '”'
    progress.querySelector('.research-count').textContent =
      checked +
      ' records screened · ' +
      matched +
      ' distinct matches' +
      (paused.length
        ? ' · ' + paused.join(' and ') + ' rate limit reached'
        : failed
          ? ' · Some requests failed'
          : '')
    if (dataset)
      progress.querySelector('.research-top').textContent =
        dataset +
        ' · ' +
        (observations
          ? observations + ' rows checked. Reviewing related sources.'
          : observations === null
            ? 'No complete table available. Reviewing related sources.'
            : 'Checking for compatible data.')
    else if (top) progress.querySelector('.research-top').textContent = 'Leading source · ' + top
  }
  try {
    const found = await investigate(input.question, input.plan.depth, controller.signal, update, {
      cache: searchCache,
      lookupData: async (query, signal) => {
        const response = await fetch('/api/measurements', {
          method: 'POST',
          headers: { 'X-OpenExplora': '1' },
          body: JSON.stringify({ query }),
          signal,
          cache: 'no-store',
        })
        if (!response.ok) throw Error('Measurement catalog unavailable')
        return response.json()
      },
    })
    if (!dialog.open || !progress.isConnected || controller.signal.aborted) return
    input.sources = found.sources
    if (found.observations) input.plan.observations = 'series/1'
    input.plan.search = found.sources.length ? found.query : null
    if (!found.sources.length) input.plan.recovery = 'outline/1'
    if (!demo) input.intakeMs = found.sources.map(() => null)
    return found
  } catch (error) {
    if (!controller.signal.aborted) throw error
  } finally {
    clearInterval(timer)
    dialog.removeEventListener('close', cancel)
  }
}
function originalLink(locator) {
  const href = sourceURL(locator)
  return href
    ? '<a href="' +
        esc(href) +
        '" target="_blank" rel="noopener noreferrer">Open original record ↗</a>'
    : ''
}
function previewSources(data) {
  if (data.plan.recovery) {
    const { outline } = researchBrief(data)
    return (
      '<p>No usable comparison was found. Relevant tables or filings may still exist outside the available catalogs.</p><h3>' +
      esc(outline.title) +
      '</h3><p>No verified extracts were available. This is a proposed test.</p><p>' +
      esc(outline.test) +
      '</p><p>' +
      esc(outline.challenge) +
      '</p>'
    )
  }
  if (!data.plan.search)
    return (
      '<p>' +
      (data.sources.length
        ? esc(data.sources.map((s) => s.label).join(' · '))
        : data.plan.method === 'evidence'
          ? 'Question only. Without a search, this will stay open.'
          : 'No attached sources') +
      '</p>'
    )
  return (
    '<p>Deep research · ' +
    data.sources.length +
    (data.sources.length === 1 ? ' source' : ' sources') +
    '</p>' +
    data.sources
      .map((s) =>
        detail(
          esc(s.label),
          '<small>' +
            esc(s.kind) +
            ' · ' +
            esc(s.locator) +
            '</small><p>' +
            esc(s.text) +
            '</p>' +
            originalLink(s.locator),
        ),
      )
      .join('') +
    '<p>Check the extracts and their reuse terms before publishing.</p>'
  )
}
function preview(data, search) {
  if (data.plan.method === 'figure' || data.plan.study)
    throw Error('This method needs the private Studio. Your public run is unused.')
  const body = { ...data, retention: 'inactive-90d', consent: true, ticket: crypto.randomUUID() }
  if (new Blob([JSON.stringify(body)]).size > 262144)
    throw Error('Reduce the public extracts to under 256 KiB.')
  if (
    !publication ||
    JSON.stringify({ ...publication, ticket: null }) !== JSON.stringify({ ...body, ticket: null })
  )
    publication = body
  modal(
    'Publication preview',
    '<p id="publication-notice">Anyone can read and keep your question, sources, extracts, plan, observations and failures. Publication is public and searchable. We delete it after 90 days without a view or other activity. Opening, replaying, verifying or continuing it restarts the clock. Withdraw from the result in this browser session, or choose Report publication to request removal. Saved copies may remain. One public run per regular session.</p>' +
      (search
        ? '<p class="research-stats">' +
          (search.observations
            ? (search.cached
                ? 'Rechecked a recent table from the public catalog · Original lookup · '
                : 'Structured data checked · ') +
              search.requests +
              (search.requests === 1 ? ' publisher request · ' : ' publisher requests · ') +
              (search.bytes / 1048576).toFixed(2) +
              ' MiB read · '
            : search.dataGap
              ? 'Could not verify a complete table from ' + esc(search.dataGap) + '. '
              : '') +
          esc(search.checked) +
          ' records screened · ' +
          data.sources.length +
          ' selected' +
          (search.reused ? ' · Reused public extracts found earlier in this tab.' : '') +
          (search.paused.length
            ? ' · ' +
              esc(search.paused.join(' and ')) +
              ' limited the search. Coverage may be incomplete.'
            : search.failed
              ? ' · Some requests failed'
              : '') +
          '</p>' +
          btn('save-preview', 'Save report without publishing', 'Download') +
          briefHTML(researchBrief(data))
        : '') +
      '<div class="public-summary"><strong>' +
      esc(data.question) +
      '</strong>' +
      previewSources(data) +
      '</div>' +
      coverageWarnings(sources) +
      detail('Exact outgoing material', json(publication)) +
      '<label class="row"><input type="checkbox" id="consent" aria-describedby="publication-notice">I cleared this material for public reuse and agree to searchable publication with deletion after 90 days of inactivity.</label>' +
      primary('publish-confirm', 'Publish and run') +
      btn('close', 'Keep editing'),
  )
}
async function showReturn(node, d) {
  const { pkg, standing } = await api('runs/' + d.current)
  if (!node.isConnected || !standing) return
  const r = pkg.record,
    a = pkg.story?.decision?.artifact
  node.innerHTML =
    '<div class="visit"><strong>Since your last visit · ' +
    esc(d.state) +
    '</strong><p>' +
    esc(pkg.story?.title || d.question) +
    '</p><small>' +
    esc(d.revision > 1 ? d.decision : d.reason) +
    ' · ' +
    standing.spent +
    ' ms used · ' +
    (standing.settings.maxRevisions - d.revision) +
    ' revisions left</small>' +
    (a?.transfer === false
      ? '<p>' +
        (a.city?.repeats ? 'The daily timing pattern held. ' : '') +
        'The weekly prediction failed when the available hours changed.</p>'
      : '') +
    btn(
      'open:' + d.current,
      d.revision > 1 ? 'Read revision ' + d.revision : 'Reopen question',
      'History',
    ) +
    '</div>'
}
// Even reading the browser storage object can throw. Navigation and polling
// must work without it. Explicit draft saves still report write failures.
function optionalStorage(store, method, ...args) {
  try {
    return window[store][method](...args)
  } catch {
    return null
  }
}
let expiryTimer
const draftKey = 'oe-local-question-v1'
function draftText() {
  if (demo) return ''
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey))
    if (draft?.expires > Date.now() && typeof draft.text === 'string') {
      clearTimeout(expiryTimer)
      expiryTimer = setTimeout(draftText, draft.expires - Date.now() + 10)
      return draft.text
    }
    optionalStorage('sessionStorage', 'removeItem', draftKey)
  } catch {}
  return ''
}
function sessionLabel(receipt) {
  const action = receipt?.withdrawn
    ? btn('settings', 'Publication withdrawn', 'Globe', '')
    : receipt?.run
      ? btn('open:' + esc(receipt.run), 'Reopen my Exploration', 'History', '')
      : btn('settings', 'One public run', 'Globe', '')
  return (
    '<div class="session-bar">' +
    action +
    '</div><div class="privacy">' +
    (receipt?.withdrawn || receipt?.run
      ? 'You’ve used this session’s public run. Explore privately in the Mac app.'
      : 'No account or Mac needed. Your question, sources and results will stay public and searchable until deleted after 90 days without a view or other activity.') +
    '</div>'
  )
}
function refreshPublication(node, render) {
  api('info')
    .then(({ publication }) => {
      if (!node.isConnected || JSON.stringify(info.publication) === JSON.stringify(publication))
        return
      info.publication = publication
      node.innerHTML = render(publication)
    })
    .catch(() => {})
}
function home(reset = true) {
  clearTimeout(poll)
  dialog.close()
  archiveReview = null
  if (reset) {
    suggestedMode = null
    question = ''
    sources.forEach((s) => s.url && URL.revokeObjectURL(s.url))
    sources = []
    parent = null
    plan = null
  }
  main.className = ''
  syncWordmark()
  $('#run-status').textContent = ''
  document.body.className = 'home'
  main.onchange = null
  main.innerHTML =
    '<img class="voyage" src="/brand/voyage.svg" alt=""><h1>What would you like to <em>understand, solve or improve?</em></h1><div class="actions studio-start">' +
    (demo && info.availability ? '<p role="status">' + esc(info.availability) + '</p>' : '') +
    btn('ask', 'Ask a question', 'Plus', '') +
    (demo
      ? btn('mac', 'Get the Mac app', 'Download')
      : btn('import', 'Open Exploration', 'FolderOpen')) +
    '<a class="outline demo-link" href="#demo">' +
    icon('Play') +
    'Demo</a></div>' +
    (demo
      ? ''
      : '<div id="changes-home"></div><div class="actions" id="draft-choice">' +
        (draftText()
          ? btn('recover-draft', 'Restore question', 'History', '') +
            btn('discard-draft', 'Discard draft', 'Trash2', '')
          : '') +
        '</div>') +
    '<div class="composer"><div class="chips" id="chips"></div><textarea id="question" aria-label="Exploration question" placeholder="Describe a problem, ask a question or drop your evidence here…" rows="2">' +
    esc(question) +
    '</textarea><div class="spread"><div class="row">' +
    btn('attach', '<span>Add sources</span>', 'Paperclip', 'attach') +
    (demo
      ? btn('search-public', '<span>Search archive</span>', 'Search', 'attach')
      : info.archiveSearch
        ? btn('archive-search', '<span>Search Library</span>', 'Search', 'attach')
        : '') +
    '<span class="sep"></span>' +
    round('record', 'Record a voice note', 'Mic') +
    '</div>' +
    primary('explore', 'Explore') +
    '</div></div>' +
    (demo
      ? '<div id="public-session" aria-live="polite">' + sessionLabel(info.publication) + '</div>'
      : readerBar() +
        '<div class="privacy">Private by default · your work stays in the local archive</div>') +
    '<div class="try">Simulated field studies</div><div class="examples">' +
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
  if (demo) refreshPublication($('#public-session'), sessionLabel)
  if (!demo)
    api('continuity')
      .then((data) => {
        const fresh = data.directives.find(
          (d) =>
            d.current &&
            d.revision > 1 &&
            Number(optionalStorage('localStorage', 'getItem', 'revision-' + d.root) || 0) <
              d.revision,
        )
        const node = $('#changes-home')
        const d = fresh || data.directives.find((d) => d.current && d.state !== 'stopped')
        if (node && d) return showReturn(node, d)
      })
      .catch(() => {})
  $('#question').oninput = (e) => {
    suggestedMode = null
    question = e.target.value
    if (!demo)
      $('#draft-choice').innerHTML =
        (question.trim()
          ? btn('save-draft', 'Save question in this tab for 30 minutes', 'FileText', '')
          : '') + (draftText() ? btn('discard-draft', 'Discard draft', 'Trash2', '') : '')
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
      (s.sheets
        ?.map((sheet, j) =>
          detail(
            'Sheet ' + (j + 1) + ' · ' + esc(sheet.name),
            '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">' +
              esc(sheet.review) +
              '</pre>' +
              (sheet.text
                ? btn('sheet:' + i + ':' + j, 'Use this table', 'Check')
                : '<p>Manual review required. No values selected.</p>'),
          ),
        )
        .join('') || '') +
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
function coverageWarnings(inputs) {
  return inputs
    .map(coverageNotice)
    .filter(Boolean)
    .map((x) => '<p class="notice" role="status">' + esc(x) + '</p>')
    .join('')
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
  if (plan.method === 'coverage') {
    document.body.className = ''
    main.className = 'field-review'
    main.onchange = null
    main.innerHTML = desk.review(question, sources, plan)
    enterScreen('Review Exploration', main.querySelector('h1'))
    const period = $('input[name=period]')
    if (period)
      main.onchange = (e) => {
        if (e.target.name === 'period') {
          const src = studySource(e.target.value)
          const box = $('.field-plan details')
          box.querySelector('summary').textContent = 'Inspect ' + src.label
          box.querySelector('pre').textContent = src.text
        }
      }
    window.scrollTo(0, 0)
    return
  }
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
    coverageWarnings(sources) +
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
    '<details class="project-brief"><summary>Scope and limits</summary><p id="scope-budget"></p></details><div class="review-footer"><div id="review-assist"></div>' +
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
    const terms = lookupTerms(question, plan, sources)
    const start = $('.review-footer .primary')
    start.innerHTML =
      (terms
        ? demo
          ? 'Search and preview'
          : 'Search and start'
        : demo
          ? 'Preview publication'
          : 'Start Exploration') + icon('ArrowRight')
    const research = !!terms
    document.querySelectorAll('.direction-copy span').forEach((node, i) => {
      node.textContent =
        research && i < 2
          ? i === 0
            ? 'About 2½ min · Compare findings from up to 6 sources.'
            : 'About 5 min · Examine trade-offs and limitations across up to 10 sources.'
          : directions[i][2]
    })
    $('#scope-budget').textContent =
      problemFor(question, plan, sources).check +
      ' ' +
      (demo ? 'Public once approved. ' : 'Private on this Mac. ') +
      (research
        ? 'Research first, then allow up to ' + plan.seconds + ' seconds for verification. '
        : plan.seconds + ' seconds per result. ') +
      (plan.mode === 'once' ? 'One result. ' : 'Up to eight results while the app is open. ') +
      (terms
        ? 'Checks and replays use saved extracts offline.'
        : 'Only reviewed evidence. Stop on failure, cancellation or budget. No automatic web requests.')
    const changed = archiveReview && question !== archiveReview.question
    $('#route-tip').textContent = !question
      ? 'Add a question so I can choose what to check.'
      : changed
        ? 'Your question changed. Check the originals again to update the evidence.'
        : (studyPrompt(question, sources) || guidance(question, plan, sources)) +
          (plan.recheck && plan.method === 'matched'
            ? ' With multiple conditions, I’ll also leave each one out and recompute the balanced gap.'
            : plan.recheck && problemFor(question, plan, sources).proposal?.goal === 'estimate'
              ? ' With four or more pairs, I’ll also test every two-pair omission.'
              : '')
    $('#review-goals').innerHTML = terms
      ? '<p class="notice">Deep Research will search for “' +
        esc(terms) +
        '” on OpenAlex and Wikipedia. If needed, Europe PMC receives shorter terms. ' +
        (plan.depth === 'deep' && measurementPlan(terms)
          ? 'OpenExplora also receives these reviewed terms to check ' +
            esc(measurementPlan(terms).publisher) +
            '. Publishers receive dataset and period requests only. '
          : '') +
        (demo ? 'Review the findings before publishing.' : 'Results stay in your Library.') +
        '</p>' +
        detail(
          'Review all search terms',
          '<p>Searches may use shorter combinations and related research terms. If services are unavailable, this tab may reuse public extracts for these terms for up to 30 minutes.</p><ol>' +
            researchPlan(terms, plan.depth)
              .map(
                (step) =>
                  '<li>' +
                  esc(step.phrase) +
                  (step.articleQuery !== step.phrase
                    ? '<br><small>Wikipedia · ' + esc(step.articleQuery) + '</small>'
                    : '') +
                  '</li>',
              )
              .join('') +
            '</ol><p>Europe PMC · ' +
            [...new Set(researchPlan(terms, plan.depth).map((step) => step.alternative))]
              .map(esc)
              .join(' · ') +
            '</p>',
        )
      : goalOptions()
    if (question && !terms && !sources.length && plan.method === 'evidence')
      $('#route-tip').textContent =
        'No public search terms selected. You can continue offline or edit the question to use general terms without private details or links.'
    $('#review-visual').innerHTML =
      plan.method === 'figure' && sources[0]?.kind === 'Plot region'
        ? plotPreview(sources[0]) +
          '<p>Both marks need the same scale, increasing upward.</p>' +
          (sources[0].region
            ? '<label class="row"><input type="checkbox" id="color-review">Let Glimmer inspect this crop in colour at 384 × 384. Only the monochrome sample is archived.</label>'
            : '')
        : ''
    const { name, ready, lite } = readerState()
    $('#review-assist').innerHTML =
      (terms
        ? btn(
            (demo ? 'preview' : 'run') + ':offline',
            demo ? 'Preview without search' : 'Start offline',
          )
        : '') +
      (!demo && ready && plan.method !== 'figure'
        ? '<span class="quiet-check">' + icon('Sparkles') + name + ' · Local review</span>'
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
    } else if (el.id === 'when-idle') plan.mode = el.checked ? 'idle' : 'keep'
    else if (el.id === 'use-lesson') plan.lesson = el.checked
  }
  if (entering) {
    window.scrollTo(0, 0)
    enterScreen('Plan your Exploration', $('.review-back'))
  }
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
    sources: sources.map((source) => {
      const { text, label, kind, locator } = source
      const notice = coverageNotice(source)
      return { text, label, kind, locator: notice ? locator + ' · ' + notice : locator }
    }),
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
    const fresh =
      d.revision > Number(optionalStorage('localStorage', 'getItem', 'revision-' + d.root) || 0)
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
  const research = Boolean(r.plan.search || s.outline)
  main.className = 'reading'
  main.innerHTML =
    '<div class="spread">' +
    btn('new', 'New', 'Plus', '') +
    '<div class="row">' +
    (research
      ? btn('html', 'Save report', 'FileText') + btn('print', 'Print or save PDF', 'BookOpen')
      : '') +
    btn('outputs', 'Outputs', 'Download', 'primary') +
    btn('actions', 'Actions', 'Menu') +
    '</div>' +
    '</div>' +
    (r.parent && !r.imported
      ? '<div class="row">' +
        btn('parent', 'Parent Exploration', 'GitFork', '') +
        '<small id="changes"></small></div>'
      : '') +
    (research ? story(displayStory(r, s), current.pkg.challenge, !demo) : '') +
    (s.type === 'coverage' ? desk.trail(r, s, current) : timeline(r)) +
    editionPanel(current.dated, { id: r.id }) +
    (current.recall ? archiveCard(current.recall) : '') +
    sourceReview(r) +
    (research ? '' : story(displayStory(r, s), current.pkg.challenge, !demo)) +
    (s.type === 'coverage'
      ? desk.challenge(s.decision.artifact) + desk.keep(r, current) + timeline(r)
      : '') +
    desk.stewardship(current.canEdit) +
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
    r.sources
      .filter((s) => s.locator.includes(' · Missing from the original sample: '))
      .map((s) => '<p class="notice">' + esc(s.locator) + '</p>')
      .join('') +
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
    (demo
      ? s.type === 'coverage'
        ? ''
        : btn('carry', 'Continue on my Mac', 'Download')
      : btn('fork', 'Fork', 'GitFork')) +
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
            accepted: r.accepted,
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
    ' ms of work' +
    (r.waitMs !== undefined ? ' · ' + r.waitMs + ' ms queued' : '') +
    '</small></div>'
  showStudy(main, r, demo)
  bindPlayer()
  if (r.parent && !r.imported)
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
      (current.pkg.record.plan.search ? originalLink(e.location) : '') +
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
  const controls = demo
    ? canEdit && running
      ? btn('stop', 'Stop', 'Square')
      : ''
    : canEdit && replay < 0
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
    '<h1 class="progress-title">' +
    esc(r.question) +
    '</h1>' +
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
    esc(
      last?.observation ||
        (demo && !running
          ? 'No checks completed.'
          : demo
            ? 'Waiting for the first check…'
            : 'Preparing the first test…'),
    ) +
    '</h2><p><b>Next </b> ' +
    esc(r.reason || last?.next || r.rules[1]) +
    '</p>' +
    '<small>' +
    (r.waitMs !== undefined ? r.waitMs + ' ms queued · ' : '') +
    steps.length +
    ' observations · ' +
    (total / 1000).toFixed(3) +
    ' of ' +
    r.plan.seconds +
    ' s used' +
    (r.plan.method === 'coverage'
      ? ' · ' + steps.length + ' of 4 checks recorded'
      : last?.artifact.count
        ? ' · ' +
          last.artifact.count.toLocaleString('en-US') +
          ' ' +
          caseUnit(r, last.artifact.count) +
          ' checked'
        : '') +
    '</small>' +
    (!done
      ? '<progress aria-label="Time allowance used" value="' +
        total +
        '" max="' +
        r.plan.seconds * 1000 +
        '"></progress>'
      : '') +
    (demo && !running && !done && replay < 0
      ? '<div role="status"><p>This attempt used the session’s publication. Save the partial record or report the problem below. Include this reference if you need help.</p><code style="overflow-wrap:anywhere">' +
        esc(r.id) +
        '</code></div>'
      : '') +
    '<div class="actions">' +
    controls +
    (replay < 0
      ? (demo ? '' : btn('fork', running ? 'Redirect' : 'Fork', 'GitFork')) +
        (steps.length
          ? btn('replay', 'Replay', 'RotateCcw') + btn('verify', 'Verify', 'ShieldCheck')
          : '')
      : '') +
    '</div></div>' +
    desk.stewardship(canEdit) +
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
    btn('export', demo ? 'Save partial record' : 'Export package', 'Download') +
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
  const data = await api('runs/' + id + (demo && !first ? '?poll=1' : ''))
  if (location.hash.split('/')[1] !== id) return
  document.body.className = ''
  if (
    first ||
    data.pkg.sha256 !== current?.pkg.sha256 ||
    JSON.stringify(data.connections) !== JSON.stringify(current?.connections) ||
    JSON.stringify(data.standing) !== JSON.stringify(current?.standing)
  ) {
    if (data.standing?.current === id && !document.hidden)
      optionalStorage(
        'localStorage',
        'setItem',
        'revision-' + data.standing.root,
        data.standing.revision,
      )
    const focused = main.contains(document.activeElement) && document.activeElement
    const action = focused?.dataset?.do
    current = data
    renderRun()
    const { record, story } = data.pkg
    const target = main.querySelector('h1') || main
    const retained = action && main.querySelector('[data-do="' + CSS.escape(action) + '"]')
    if (!first && retained && !dialog.open) retained.focus({ preventScroll: true })
    else if (first || (focused && !focused.isConnected && !dialog.open)) {
      enterScreen(story ? 'Finding' : 'Exploration ' + record.status, target)
      if (
        target.getBoundingClientRect().bottom > innerHeight ||
        target.getBoundingClientRect().top < 0
      )
        target.scrollIntoView({ block: 'start' })
    }
    if (!first && (!focused || retained))
      screenTitle(story ? 'Finding' : 'Exploration ' + record.status)
    const message = story
      ? 'Exploration complete. ' + displayStory(record, story).title
      : 'Exploration ' +
        record.status +
        '. ' +
        record.steps.length +
        ' observations recorded. ' +
        (record.reason || '')
    if ($('#run-status').textContent !== message) $('#run-status').textContent = message
    if (first) {
      const seen = optionalStorage('localStorage', 'getItem', id)
      if (seen !== null && data.pkg.record.steps.length > Number(seen))
        toast(
          'While you were away · ' +
            (data.pkg.record.steps.length - Number(seen)) +
            ' new observations',
        )
    }
    if (!document.hidden)
      optionalStorage('localStorage', 'setItem', id, data.pkg.record.steps.length)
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
    (demo
      ? '<p>Publications stay searchable until deleted after 90 days without a view or other activity. Open a result to withdraw your own in this session or use Report publication to request removal.</p>'
      : '<div id="continuity"></div>') +
      '<input id="search" type="search" aria-label="Search Explorations" placeholder="Search questions and findings"><div id="entries"></div>' +
      (!demo ? btn('import', 'Import a package', 'Upload') : ''),
  )
  const entries = $('#entries')
  const search = $('#search')
  let request = 0
  const refresh = async (offset = 0) => {
    const seq = ++request
    const { items: runs, more } = await api(
      'runs?offset=' + offset + '&q=' + encodeURIComponent(search.value),
    )
    if (!entries.isConnected || request !== seq) return
    entries.innerHTML =
      (runs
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
        .join('') ||
        (more ? '<p>No matches on this page.</p>' : '<p>No matching Explorations yet.</p>')) +
      (offset ? '<button type="button" id="previous-page">Previous page</button>' : '') +
      (more ? '<button type="button" id="next-page">Next page</button>' : '')
    const page = (next) => {
      search.focus()
      refresh(next)
    }
    if (offset) $('#previous-page').onclick = () => page(offset - 100)
    if (more) $('#next-page').onclick = () => page(offset + 100)
  }
  await updates()
  search.oninput = () => refresh()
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
    m?.state === 'quarantined' &&
    typeof result?.role === 'string' &&
    !['annual', 'sensor'].includes(result.role) &&
    [result.probes, result.retained, result.gain].every(Number.isSafeInteger) &&
    result.probes > 0 &&
    result.retained >= 0 &&
    result.retained <= result.probes &&
    result.retained - result.gain >= 0 &&
    result.retained - result.gain <= result.probes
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
      (['annual', 'sensor'].includes(result?.role) || result?.feedback
        ? '<p>' + esc(learningScores(result)) + '</p>'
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
    '<p>Primary local text and image review for adults. AI can misread evidence or miss corrections. Check originals before relying on a result.</p>' +
    '<details class="model-terms"><summary>Model details and usage</summary><p>' +
    link(file + spec.usageFile, 'Meta’s usage policy') +
    ' covers model use. Use only material you have the right to process. Do not present generated output as human work or use this review to operate safety-critical equipment.</p>' +
    '<p>Requires Apple silicon, macOS 26.2 or later and at least 24 GiB of memory. The checkpoint is 17.95 GB. Allow a minute for a cold start.</p>' +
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
  syncWordmark()
  if (demo)
    return modal(
      'Public web',
      '<p>One public Exploration per browser session. Everyone can inspect the question, evidence extracts and results, including stopped or failed attempts. Records stay searchable until deleted after 90 days without a view or other activity. Use Report publication to request removal or withdraw your own from its result. Copies can remain with recipients.</p>' +
        btn('library', 'Public archive', 'Library'),
    )
  const h = info.hardware,
    m = info.model
  if (info.edition) {
    const { active, name, lite, ready } = readerState()
    return modal(
      lite ? 'OpenExplora Lite' : 'OpenExplora Standard',
      '<p class="model-credit">' +
        esc(name) +
        '</p><p>' +
        esc(h.cpu) +
        ' · ' +
        h.ram +
        ' GiB · macOS ' +
        esc(h.device.os) +
        ' · ' +
        h.disk +
        ' GiB free</p>' +
        (lite
          ? '<p>Google DeepMind’s <a href="https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf" target="_blank" rel="noreferrer">Gemma 4 E4B IT</a> · Apache 2.0. Local text proposals with a 3,072 token context. Visual AI and Glimmer training are unavailable in Lite.</p>'
          : modelCredit(m.spec)) +
        '<p>' +
        (ready
          ? 'Your model runs locally. The first use checks the bundled weights and can take a minute.'
          : active.busy
            ? 'Checking the local reader…'
            : esc(h.device.reason || 'The model needs attention.')) +
        ' The independent calculations work offline. No setup download.</p><p>Your Library is stored separately in Application Support. Quit this app before switching editions. Reinstall the edition to repair its model.</p>' +
        (active.error ? '<p class="error">' + esc(active.error) + '</p>' : '') +
        (active.verified ? '<p>Verified on this Mac</p>' : '') +
        '<div class="actions">' +
        (ready ? btn(lite ? 'reader:install' : 'install', 'Check reader', 'ShieldCheck') : '') +
        (!lite ? btn('learning', 'Local learning', 'Sparkles') : '') +
        btn('settings', 'Refresh status', 'RefreshCw') +
        '</div>' +
        btn('close', 'Back to workspace', 'ArrowRight', 'primary'),
    )
  }
  modal(
    'Local workspace',
    (info.readerMode === 'lite'
      ? '<p>Lite is selected for local text proposals. Glimmer learning is paused.</p>'
      : btn('learning', 'Local learning', 'Sparkles')) +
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
      '<p>macOS ' +
      esc(h.device.os) +
      ' · ' +
      (h.device.thermal ? 'Thermal limits active' : 'No reported CPU throttle') +
      ' · ' +
      h.device.pressure +
      '% memory headroom</p><p>' +
      esc(
        m.installed && h.device.capable
          ? 'Local reader installed.'
          : h.device.reason || 'Set up Glimmer for local reasoning and image review.',
      ) +
      ' The core tools work offline.</p>' +
      '<h3>Glimmer · Primary reader</h3>' +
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
      (info.readerMode === 'lite'
        ? btn('reader:glimmer', 'Return to Glimmer', 'Sparkles')
        : !m.busy
          ? '<div class="actions">' +
            (h.device.capable && (!h.device.reason || m.installed)
              ? btn('install', m.installed ? 'Check model' : 'Download or resume', 'Download') +
                (m.installed ? btn('repair', 'Repair setup', 'RefreshCw') : '')
              : '') +
            (m.installed || m.bytes ? btn('uninstall', 'Remove weights', 'Trash2') : '') +
            '</div>'
          : '') +
      (info.lite?.runtime
        ? '<details class="lite-options" ' +
          (info.readerMode === 'lite' || info.lite.busy || info.lite.verified || info.lite.error
            ? 'open'
            : '') +
          '><summary>OpenExplora Lite · Experimental</summary><p>Use a smaller text reader on this Mac. <a href="https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf" rel="noreferrer" target="_blank">Gemma 4 E4B IT</a> by Google DeepMind · Apache 2.0 · 5.15 GB · llama.cpp. Short context, no visual model or Glimmer training. Calculations stay available. Switch back at any time.</p><p>' +
          esc(info.lite.error) +
          '</p><div class="actions">' +
          (info.lite.busy
            ? 'Checking Lite…'
            : (info.readerMode === 'lite'
                ? '<b>Selected</b>'
                : info.lite.verified
                  ? primary('reader:lite', 'Use Lite')
                  : btn(
                      'reader:setup',
                      info.lite.installed ? 'Check Lite' : 'Download or resume Lite',
                      'Download',
                    )) +
              (info.lite.installed || info.lite.bytes
                ? btn('reader:remove', 'Remove Lite', 'Trash2')
                : '')) +
          '</div></details>'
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
let studioDraft
function showDemo() {
  if ($('#question'))
    studioDraft = { question, sources, plan, parent, suggestedMode, archiveReview }
  main.className = 'demo-page'
  document.body.className = 'world'
  main.onchange = null
  main.innerHTML = desk.hero(info.publication)
  if (demo) refreshPublication($('#demo-actions'), desk.demoActions)
  main.querySelector('h1').focus({ preventScroll: true })
}
function route() {
  syncWordmark()
  clearTimeout(poll)
  dialog.close()
  replay = -1
  window.scrollTo(0, 0)
  if (location.hash === '#demo') return showDemo()
  if (studioDraft) {
    const draft = studioDraft
    studioDraft = null
    if (!location.hash || location.hash === '#home') {
      ;({ question, sources, plan, parent, suggestedMode, archiveReview } = draft)
      home(false)
      $('.demo-link').focus({ preventScroll: true })
      return
    }
    for (const source of draft.sources) if (source.url) URL.revokeObjectURL(source.url)
  }
  if (/^#run\/[\da-f-]{36}(?:\/[a-z0-9-]+)?$/.test(location.hash))
    loadRun(location.hash.split('/')[1], true).catch((e) => {
      home()
      toast(e.message)
    })
  else if (!demo && /^#open\/[0-9a-f-]{36}$/.test(location.hash)) {
    const token = location.hash.slice(6)
    history.replaceState(null, '', '#home')
    home()
    api('open-file', { token })
      .then(openRecord)
      .catch((e) => toast('Could not verify this Exploration. ' + e.message))
  } else home()
}
async function openRecord(pkg) {
  if (!pkg.record?.intake) return go((await api('import', pkg)).id)
  const { proof, title } = await api('inspect', pkg)
  const r = pkg.record
  modal(
    'Read-only measurement',
    '<p>' +
      esc(r.question) +
      '</p><h3>' +
      esc(title) +
      '</h3><p>' +
      proof.verified +
      ' observations replayed with the installed checker. Keep the original file. This table depends on a separate Library. Open that Library to update it.</p>' +
      detail('Original inputs and revisions', json(r.assembly)) +
      detail('Checked observations', json(r.steps)) +
      '<small>' +
      esc(pkg.sha256) +
      '</small>',
  )
}
let retryRun
async function act(id) {
  const [action, x] = id.split(':'),
    i = Number(x),
    r = current?.pkg.record
  if (demo && r && ['carry', 'portable', 'replay', 'outputs'].includes(action))
    api('activity', { id: r.id, action }).catch((e) => toast(e.message))
  switch (action) {
    case 'skip-main':
      main.focus()
      main.scrollIntoView({ block: 'start' })
      break
    case 'save-draft':
      if (demo || !question.trim() || question.length > 2000)
        throw Error('Keep a local draft under 2,000 characters.')
      try {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({ text: question, expires: Date.now() + 1800000 }),
        )
      } catch {
        throw Error('Draft storage is unavailable. Copy your question before closing this page.')
      }
      setTimeout(draftText, 1800100)
      $('#draft-choice').innerHTML = btn('discard-draft', 'Discard saved draft', 'Trash2', '')
      toast('Saved only the question. Attachments stay out of the draft.')
      break
    case 'recover-draft':
      if (!draftText()) throw Error('This draft expired.')
      question = draftText()
      $('#question').value = question
      $('#question').focus()
      plan = null
      break
    case 'discard-draft':
      try {
        sessionStorage.removeItem(draftKey)
      } catch {
        throw Error('Could not remove the draft. Clear site data in this browser.')
      }
      $('#draft-choice').innerHTML = ''
      break
    case 'ask':
      $('#question').focus()
      $('#question').scrollIntoView({ block: 'center' })
      break
    case 'mac':
      modal('<img class="mac-mark" src="/brand/orbit.svg" alt="">OpenExplora for Mac', desk.mac())
      break
    case 'demo-compare': {
      const toggle = $('[data-do=demo-compare]')
      const paired = toggle.getAttribute('aria-pressed') !== 'true'
      toggle.setAttribute('aria-pressed', String(paired))
      $('#demo-result').innerHTML = desk.comparison(paired)
      break
    }
    case 'field':
    case 'november': {
      if (!demo) {
        info = await api('info')
        syncWordmark()
      }
      dialog.close()
      const follow = action === 'november'
      archiveReview = null
      question = follow ? r.question : studyQuestion
      sources = follow ? [studySource('2018-11'), r.sources[0]] : [studySource('2018-04')]
      parent = follow ? r.id : null
      plan = routePlan(question, sources)
      if (!follow || r.plan.city) plan.city = seoulEvidence
      if (follow) plan.window = r.plan.window
      review()
      break
    }
    case 'field-back':
      if (parent) go(parent)
      else if (location.hash === '#demo') route()
      else {
        location.hash = 'home'
        home()
      }
      break
    case 'field-accept': {
      question = $('#hour-question').value.trim()
      if (!question) return invalid($('#hour-question'), 'Enter your question.')
      if (demo && sources.length !== 1)
        throw Error(
          'Choose just one two-week log for a public comparison. Keep earlier evidence on your Mac.',
        )
      const month = $('input[name=period]:checked')?.value
      if (month) sources = [studySource(month)]
      const mode = $('input[name=pursuit]:checked')?.value || 'once'
      plan = {
        ...plan,
        mode,
        depth: mode === 'once' ? 'deep' : 'ongoing',
        window: $('input[name=window]:checked').value,
      }
      const data = payload()
      if (demo) preview(data)
      else {
        const { ready, name } = readerState()
        const ticket = crypto.randomUUID()
        if (ready)
          modal(
            'Reviewing privately',
            '<p>' +
              esc(name) +
              ' is checking the proposed comparison. The independent calculation follows.</p>' +
              btn('cancel-field:' + ticket, 'Skip AI review', 'X'),
          )
        try {
          go(
            (await api('run', { ...data, readerMode: ready ? info.readerMode : undefined, ticket }))
              .id,
          )
        } catch (e) {
          dialog.close()
          throw e
        }
      }
      break
    }
    case 'cancel-field':
      await api('model', { action: 'cancel', ticket: x })
      break
    case 'save-preview':
      if (publication && dialog.open && $('#publication-notice')) {
        const brief = researchBrief(publication)
        if (brief) download('OpenExplora-research.html', await previewReport(brief))
      }
      break
    case 'publish-confirm': {
      if (!$('#consent')?.checked || !publication)
        return invalid($('#consent'), 'Confirm this material can be published or keep editing.')
      $('#message').textContent = ''
      const data = await api('run', publication)
      info.publication = { run: data.id }
      publication = null
      go(data.id)
      break
    }
    case 'switch-hours': {
      const a = current.pkg.story.decision.artifact
      const el = $('[data-do=switch-hours]')
      const reset = el.dataset.changed === 'yes'
      el.dataset.changed = reset ? 'no' : 'yes'
      el.textContent = reset ? 'Include every selected hour' : 'Reset to verified result'
      const totals = ['a', 'b'].map((k) => a.slots.reduce((sum, p) => sum + p[k].n, 0))
      $('#what-if').textContent = reset
        ? 'Verified · ' + a.adjusted
        : 'Exploratory · ' +
          totals.join(' → ') +
          ' · ' +
          (totals[1] - totals[0]) +
          ' events. Both weeks now include closed hours.'
      break
    }
    case 'carry':
      modal(
        'Continue on my Mac',
        '<p>Save one .openexplora file. It includes the public question, inputs, plan, observations, checks, limitations and original identifier. In the Mac app, choose Open Exploration. No account or sync.</p>' +
          detail('See exactly what travels', json(current.pkg)) +
          (r.plan.recheck
            ? '<p>This file includes additional sensitivity checks. Use the updated Mac reader or the checker inside the evidence ZIP. Earlier development builds cannot verify this version.</p>'
            : '') +
          primary('portable', 'Save Exploration') +
          btn('mac', 'Get OpenExplora for Mac', 'Download'),
      )
      break
    case 'portable':
      download(r.id + '.openexplora', JSON.stringify(current.pkg))
      break
    case 'flag-public':
      await api('report', { id: r.id })
      toast('Report recorded. Reference ' + r.id)
      break
    case 'withdraw-public':
      modal(
        'Withdraw publication?',
        '<p>This removes the listing and record here. Earlier recipients can keep copies. The session allowance will stay used.</p>' +
          primary('remove-public', 'Withdraw record'),
      )
      break
    case 'remove-public':
      await api('withdraw', { id: r.id })
      info.publication = { withdrawn: true }
      location.hash = 'home'
      home()
      break
    case 'correct-hours':
      modal(
        'Correct the hourly log',
        '<p>Edit a count or operating flag. Keep dates and units fixed. A one-time private check will send the corrected log to this standing question. It will recheck matching hours within your existing limits.</p>' +
          area('Replacement log', 'correction', r.sources[0].text, 10) +
          primary('apply-hours', 'Check correction'),
      )
      break
    case 'apply-hours': {
      const source = {
        kind: 'Correction',
        locator: 'Hours revision ' + r.sources[0].sha256,
        label: 'Local revision',
        text: $('#correction').value.trim(),
      }
      const data = await api('run', {
        question: r.question,
        sources: [source],
        revisionOf: r.id,
        plan: { ...r.plan, mode: 'once', depth: 'deep' },
      })
      dialog.close()
      toast('Correction queued. Check the Library for updates.')
      break
    }
    case 'compare-hours': {
      const prior = (await api('runs/' + r.series.previous)).pkg
      const changed = r.sources[0].text.split('\n')
      const rows = prior.record.sources[0].text
        .split('\n')
        .flatMap((v, i) => (v === changed[i] ? [] : [v + ' → ' + changed[i]]))
      modal(
        'What changed?',
        '<p>Earlier · ' +
          esc(prior.story.title) +
          '</p><p>Now · ' +
          esc(current.pkg.story.title) +
          '</p>' +
          (r.plan.city
            ? '<p>Earlier weekly check · ' +
              esc(prior.story.weekly) +
              '</p><p>Revised weekly check · ' +
              esc(current.pkg.story.weekly) +
              '</p>'
            : '') +
          '<p>Changed hours · date, hour, count, operating</p><pre>' +
          esc(rows.join('\n')) +
          '</pre>' +
          btn('open:' + r.series.previous, 'Read previous result', 'History'),
      )
      break
    }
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
      if ($('.reader-bar')) $('.reader-bar').outerHTML = readerBar()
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
      $('#question').focus()
      break
    case 'search-public':
      await library()
      $('#search')?.focus()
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
        '<p>Ask a question or pick an example. OpenExplora chooses a check from your question and sources. Pick how far to explore. Check assumptions and source extracts before starting.</p><p>Open a calculation to see the data. Replay walks the saved timeline. Verify recomputes it.</p>' +
          (demo
            ? '<p>Use Public archive to reopen a result and Outputs to download it. Anyone can keep published material, including incomplete attempts. Publications remain searchable until deleted after 90 days without a view or other activity.</p><p>Use Report publication on a result to flag a problem or request removal. You can withdraw your own publication in this browser session.</p>' +
              btn('library', 'Public archive', 'Library')
            : '<p>Fork keeps both versions. Open Library to return to a run.</p>') +
          '<small>Use ⌘ or Ctrl + Enter to review.</small>' +
          btn('benchmark', 'Test citation retrieval', 'FlaskConical') +
          '<a class="outline demo-link" href="https://github.com/MoRohn/OpenExplora" target="_blank" rel="noopener noreferrer">View source on GitHub' +
          icon('ExternalLink') +
          '</a>' +
          covenantLink,
      )
      break
    case 'benchmark':
      home()
      question = 'Can a retrieval experiment preserve citations with fewer tokens?'
      plan = routePlan(question, [])
      review()
      break
    case 'cohort': {
      const result = await api('cohort', {})
      const { current, ref } = result.summary
      const gains = Object.values(result.indicators).filter(
        (x) => x.current.level < x.ref.level && x.current.direction < x.ref.direction,
      ).length
      modal(
        'Can ten years predict the next?',
        '<p>Across ' +
          result.summary.n.toLocaleString('en-US') +
          ' historical forecasts, the frozen policy beat both baselines on ' +
          gains +
          ' of ' +
          Object.keys(result.indicators).length +
          ' indicators.</p><p>Lower scores are better. Scaled value loss changed from ' +
          ref.level +
          ' with the last observed value to ' +
          current.level +
          '. The Brier score for a rise changed from ' +
          ref.direction +
          ' with the historical frequency to ' +
          current.direction +
          '.</p><p>World Development Indicators · 2016–2022 · held-out economies. Skipped ' +
          result.skipped +
          ' windows with missing observations. A historical replay cannot establish future performance. No local training took place.</p>' +
          detail(
            'Compare value loss by indicator',
            Object.entries(result.indicators)
              .map(
                ([k, x]) =>
                  '<p>' +
                  esc(result.sources.indicators[k].indicator) +
                  ' · ' +
                  x.n +
                  ' forecasts<br>' +
                  x.ref.level +
                  ' → ' +
                  x.current.level +
                  '</p>',
              )
              .join(''),
          ) +
          btn('cohort-file', 'Save observations and scores', 'Download'),
      )
      dialog.querySelector('[data-do="cohort-file"]').focus()
      dialog.querySelector('[data-do="cohort-file"]').onclick = (event) => {
        event.stopPropagation()
        download('annual-audit.json', JSON.stringify(result))
      }
      break
    }
    case 'all':
      modal(
        'Explore the examples',
        '<div class="example-browser stack">' +
          (demo ? '' : btn('cohort', 'Replay the annual forecast audit', 'History')) +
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
          '</div></div>',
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
        archiveReview = suggestedMode = null
        question = input.question
        sources = input.sources
        parent = next ? r.id : null
        plan = routePlan(question, sources)
        review()
        break
      }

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
    case 'sheet': {
      const sheet = sources[i].sheets[Number(id.split(':')[2])]
      $('#locator').value =
        sheet.name +
        ' · ' +
        sheet.range +
        ' · selected sheet ' +
        (sources[i].sheets.indexOf(sheet) + 1) +
        ' of ' +
        sources[i].sheets.length
      $('#extract').value = sheet.text
      $('#extract').focus()
      break
    }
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
      button.setAttribute('aria-label', 'Stop recording')
      button.innerHTML = icon('Square') + ' Stop'
      button.classList.add('on')
      const mic = recorder,
        tracks = stream
      mic.onstop = () => {
        tracks.getTracks().forEach((t) => t.stop())
        button.setAttribute('aria-label', 'Record a voice note')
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
      const issue = safety({ question, sources })
      if (issue) return safetyNotice(issue)
      if (!demo) {
        info = await api('info')
        syncWordmark()
      }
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
        return invalid($('#question'), 'Enter a question or choose an example.')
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
    case 'cancel-review':
      await api('model', {
        action: 'cancel',
        ticket: document.querySelector('#cancel-review').dataset.ticket,
      })
      break
    case 'preview':
    case 'run': {
      if (!$('#directive').value.trim())
        return invalid($('#directive'), 'Enter a question to start exploring.')
      const input = payload()
      const issue = safety(input)
      if (issue) return safetyNotice(issue)
      let search
      if (x !== 'offline' && lookupTerms(input.question, input.plan, input.sources)) {
        search = await collectSources(input)
        if (!search) return
        if (!demo && search.reused) toast('Using earlier public extracts from this tab.')
        const blocked = safety(input)
        if (blocked) return safetyNotice(blocked)
      }
      if (input.plan.method === 'evidence' && !input.sources.length) input.plan.search = null
      if (demo) return preview(input, search)
      dialog.close()

      const glimmer = readerState().ready && plan.method !== 'figure'
      const fingerprint = JSON.stringify([
        input,
        info.readerMode,
        $('#color-review')?.checked,
        archiveReview?.id,
        parent,
      ])
      const ticket = retryRun?.fingerprint === fingerprint ? retryRun.ticket : crypto.randomUUID()
      retryRun = { fingerprint, ticket }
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
          readerMode: glimmer ? info.readerMode : undefined,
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
      retryRun = null
      if (draftText() === input.question) optionalStorage('sessionStorage', 'removeItem', draftKey)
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

      question = r.question
      plan = structuredClone(r.plan)
      delete plan.suggestions
      delete plan.search
      delete plan.recovery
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
    case 'prev':
    case 'next': {
      if (action === 'replay') replay = 0
      else if (action === 'prev') replay = Math.max(0, replay - 1)
      else replay = replay + 1 === r.steps.length ? -1 : replay + 1
      renderRun()
      if (replay < 0) {
        enterScreen('Finding', main.querySelector('h1') || main)
        window.scrollTo(0, 0)
        $('#run-status').textContent = 'Replay finished.'
      } else {
        screenTitle('Replay')
        main.querySelector(action === 'prev' ? '[data-do=prev]' : '[data-do=next]').focus()
        $('#run-status').textContent =
          'Step ' + (replay + 1) + ' of ' + r.steps.length + '. ' + r.steps[replay].observation
      }
      break
    }
    case 'assembly': {
      const v = await api('assembly', { id: r.id })
      toast(assemblyReceipt(v))
      break
    }
    case 'standing':
      await api('directive', { id: r.id, action: x })
      await loadRun(r.id, true)
      break
    case 'verify': {
      const v = await api('verify', { id: r.id })
      toast(verificationReceipt(r, v))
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
      const { challenge: c } = current.pkg
      const s = displayStory(r, current.pkg.story)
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
      download(
        r.id + '-' + file,
        documents({ ...current.pkg, story: displayStory(r, current.pkg.story) })[file],
      )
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
      const s = displayStory(r, current.pkg.story)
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
    case 'share': {
      const derived = !!(
        r.imported ||
        r.parent ||
        r.series ||
        r.assembly ||
        r.lineage ||
        r.intake ||
        current.recall
      )
      const items = r.sources.map((src, i) => ({
        label: 'Source ' + (i + 1),
        kind: 'Text',
        locator: 'Reviewed extract',
        text: derived ? '' : src.text,
      }))
      modal(
        'Prepare public copy',
        '<p>This creates a new input file. The public demo will ask for consent separately. Other people may keep copies. Remove private details and retain required attribution.</p>' +
          (derived
            ? '<p>This result includes earlier work. Enter only the question and excerpts you have permission to redistribute. Inherited material stays out by default.</p>'
            : '') +
          area('Question for the public copy', 'share-question', derived ? '' : r.question, 2) +
          items
            .map(
              (item, j) =>
                area(
                  'Source ' + (j + 1) + ' · omit by leaving blank',
                  'share-body-' + j,
                  item.text,
                  4,
                ) +
                field('Public credit or reference', 'share-credit-' + j, '') +
                '<label class="row"><input type="checkbox" id="rights-' +
                j +
                '">I can share this excerpt and its attribution.</label>',
            )
            .join('') +
          primary('preview-copy', 'Preview exact file'),
      )
      break
    }
    case 'preview-copy': {
      const ask = $('#share-question').value.trim()
      const approved = r.sources.flatMap((_, j) => {
        const text = $('#share-body-' + j).value.trim()
        if (!text) return []
        const locator = $('#share-credit-' + j).value.trim()
        if (!$('#rights-' + j).checked || !locator || locator.length > 300 || text.length > 30000)
          throw Error(
            'Check reuse permission and supply a public reference for source ' + (j + 1) + '.',
          )
        return [{ text, locator, kind: 'Text', label: 'Source ' + (j + 1) }]
      })
      const data = { question: ask, sources: approved }
      if (!ask || ask.length > 2000 || (r.sources.length && !approved.length))
        throw Error(
          'Add the question and at least one cleared excerpt when the original used sources.',
        )
      if (
        /https?:\/\/|OE1\||BEGIN .*PRIVATE KEY|[\w.+-]+@[\w.-]+\.|(?:password|secret|token|api.?key)\s*[:=]|sk-[\w-]{12,}/i.test(
          JSON.stringify(data),
        )
      )
        throw Error('Use offline references and remove links, private identifiers and secrets.')
      const bytes = JSON.stringify(data, null, 2)
      if (new Blob([bytes]).size > 250000) throw Error('Reduce the excerpts before sharing.')
      modal(
        'Review exact file',
        '<p>Only these bytes leave the workspace when you save. No automatic upload.</p><pre id="outgoing">' +
          esc(bytes) +
          '</pre><label class="row"><input id="clear-copy" type="checkbox">I reviewed this entire file and cleared it for public reuse.</label>' +
          primary('copyfile', 'Download reviewed copy'),
      )
      break
    }
    case 'copyfile':
      if (!$('#clear-copy')?.checked) throw Error('Confirm public reuse before downloading.')
      download('openexplora-input.json', $('#outgoing').textContent)
      dialog.close()
      break
    case 'import':
      filePicker(async ([file]) => {
        if (file.size > 5e6) throw Error('Package too large')
        const pkg = JSON.parse(await file.text())
        await openRecord(pkg)
      }, '.openexplora,.json')
      break
    case 'reader':
      if (x === 'setup' && !info.lite.installed)
        return modal(
          'Download OpenExplora Lite?',
          '<p>Fetch 5.15 GB from Hugging Face and verify the checkpoint locally. This does not change the primary reader. Choose Use Lite after verification.</p>' +
            primary('reader:install', 'Download and verify'),
        )
      await api('reader', { action: x === 'setup' ? 'install' : x })
      await settings()
      if ($('.reader-bar')) $('.reader-bar').outerHTML = readerBar()
      break
    case 'repair':
    case 'install':
      if (action === 'repair' || !info.model.installed)
        return modal(
          'Set up Glimmer?',
          '<p>Download the Meta checkpoint (17.95 GB), uv, managed Python and the pinned runtime from Hugging Face, GitHub and PyPI. Setup verifies the files and runs a local smoke test. Your archive stays here. You can use core tools while setup runs.</p>' +
            modelCredit(info.model.spec) +
            primary('confirm-setup:' + action, 'Download and verify'),
        )
      await api('model', { action: 'install' })
      await settings()
      break
    case 'confirm-setup':
      await api('model', { action: x })
      await settings()
      break
    case 'uninstall':
      await api('model', { action: 'remove' })
      await settings()
      break
  }
}
// A long collapsed extract becomes scrollable only when its details open.
document.addEventListener(
  'toggle',
  (event) => {
    const details = event.target
    if (!details.matches('details[open]')) return
    for (const block of details.querySelectorAll('pre')) {
      if (block.scrollHeight <= block.clientHeight && block.scrollWidth <= block.clientWidth)
        continue
      block.tabIndex = 0
      block.setAttribute('role', 'region')
      block.setAttribute('aria-label', details.querySelector('summary').textContent)
    }
  },
  true,
)
document.addEventListener('click', async (e) => {
  const link = e.target.closest('[data-evidence]')
  if (link) {
    e.preventDefault()
    link.focus({ preventScroll: true })
    inspect(link.dataset.evidence)
    return
  }
  const button = e.target.closest('[data-do]')
  if (!button || button.getAttribute('aria-disabled') === 'true') return
  // Native disabling drops the active element before showModal can save it.
  if (!dialog.open && !button.matches(':focus') && !button.matches('.skip'))
    button.focus({ preventScroll: true })
  button.setAttribute('aria-disabled', 'true')
  try {
    await act(button.dataset.do)
  } catch (e) {
    toast(e.message)
  } finally {
    button.removeAttribute('aria-disabled')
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
if (!demo && info.firstRun) api('onboard', {}).catch((e) => toast(e.message))

import { reviewSpans } from './outputs.js'
function sourceReview(r) {
  const audit = reviewSpans(r)
  if (!audit || !audit.rows.length) return ''
  return (
    '<details class="record"' +
    (audit.incomplete ? ' open' : '') +
    '><summary>Source review · ' +
    audit.distinct +
    ' distinct lines</summary><p>' +
    esc(audit.status) +
    '</p>' +
    audit.rows
      .map(
        (x) =>
          '<blockquote>' +
          esc(x.text) +
          '</blockquote><small>Source ' +
          x.source +
          ' · characters ' +
          (x.start + 1) +
          '–' +
          x.end +
          (x.copies ? ' · ' + x.copies + ' repeated copies' : '') +
          '</small>',
      )
      .join('') +
    '</details>'
  )
}
