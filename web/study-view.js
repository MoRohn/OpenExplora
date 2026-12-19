import { studyStage, storerooms } from './featured-studies.js'

// Static copy belongs only to the exact synthetic fixtures, never a user's edited run.
export function studyPrompt(question, sources) {
  const stage = studyStage({ question, sources })
  return stage && (stage.followup ? stage.study.followup : stage.study.prompt)
}

function interpretation(art, followup, result) {
  if (art === 'amphora' && result.type === 'derived rule') {
    const held = result.predictions.filter((row) => row.stage === 'confirmation')
    const miss = held.find((row) => !row.pass)
    if (!followup && miss)
      return `The rule predicts ${miss.prediction} jars in room ${miss.key}. The catalog requires at least ${miss.actual}. Look for what survives when a rim is missing.`
    if (followup && !miss)
      return 'All five new counts match. The number of fragments doubled, but the minimum jar count fell from ten to nine. Fragment counts alone cannot tell us whether trade grew.'
  }
  if (art === 'shield' && result.type === 'paired comparison') {
    if (!followup && result.weak.includes('A8'))
      return 'Seven coated tiles stayed cooler. Pair A8 ran 100 °C hotter and reversed the average. A fresh batch can test whether the result repeats.'
    if (followup && result.branch === 'sign check')
      return 'Every coated tile in this batch stayed cooler. The first batch still needs investigation. Inspect the A8 probes and the tile before drawing a conclusion.'
  }
  if (art === 'kelp') {
    if (!followup && result.reversed)
      return 'Five of the nine kelp dives were shallow. Only one rock dive was. A balanced survey can check whether that difference explains the pattern.'
    if (followup && result.matched)
      return 'With equal sampling at each depth, the pooled count agrees with all three depth comparisons. Check whether kelp also changes how easily divers spot fish.'
  }
}

export function showStudy(main, record, demo) {
  const stage = studyStage(record)
  if (!stage || record.status !== 'complete') return
  const { study, followup } = stage
  const artifact = record.steps.at(-1).artifact
  const text = interpretation(study.art, followup, artifact.result ?? artifact)
  if (!text) return
  const panel = document.createElement('section')
  panel.className = 'study-result'
  panel.innerHTML = `<img src="/brand/${study.art}.svg" alt="">
   <div><strong>${study.subject} · ${followup ? 'Follow-up' : 'First test'} · Simulation</strong><p></p></div>`
  panel.querySelector('p').textContent = text
  if (!followup && !demo)
    panel.insertAdjacentHTML(
      'beforeend',
      `<button class="primary" data-do="study-next">${study.next}</button>`,
    )
  main.querySelector('.story').before(panel)
  if (study.art === 'amphora' && followup) mountCatalog(panel, artifact.result.predictions)
}

// Schematic pieces in a guessed pairing share one outline. No join is asserted.
function jar(kind) {
  const rim = kind !== 'base'
  const base = kind !== 'rim'
  return `<svg viewBox="0 0 42 74" aria-hidden="true">
    <path d="M14 6H28V19Q44 26 32 48L24 63V67H28V70H14V67H18V63L10 48Q-2 26 14 19Z"
      stroke="#b7a791" stroke-dasharray="3 3" fill="none"/>
    ${
      rim
        ? `<path d="M15 15Q3 8 4 23Q4 30 10 32M27 15Q39 8 38 23Q38 30 32 32" stroke="#873a28" stroke-width="3" fill="none"/>
    <path d="M11 4H31V9H28V20Q36 23 36 31L27 29L23 34L17 28L6 31Q6 23 14 20V9H11Z" fill="#bb5430"/>
    <path d="M14 10H28M14 17H28" stroke="#ffcb87" stroke-width="2"/>`
        : ''
    }
    ${base ? '<path d="M10 47L18 49L23 44L32 47L24 63V67H28V70H14V67H18V63Z" fill="#893b2a"/>' : ''}
    ${kind === 'whole' ? '<path d="M6 28Q5 38 11 49L22 60L31 49Q37 38 36 28Z" fill="#bb5430"/><path d="M7 33H35L33 42H9Z" fill="#332e2b"/><path d="M9 35L15 40L21 35L27 40L33 35" stroke="#ffd895" stroke-width="2" fill="none"/>' : ''}
  </svg>`
}

function mountCatalog(panel, predictions) {
  const view = document.createElement('section')
  view.className = 'pottery'
  view.innerHTML = `<div class="spread"><h2>How many jars do the finds represent?</h2>
    <button type="button" class="outline">Reset to minimum</button></div>
    <p>Pair a rim with a base if they could belong to one jar. Move either slider to try fewer pairs.</p>
    <div class="pottery-rooms"></div>
    <p class="pottery-note">Each outline represents one jar. The evidence sets a minimum. Other jars may have left only body fragments or no trace.</p>`
  panel.after(view)
  const reset = []
  for (const [name, sherds, whole, rims, bases] of storerooms.slice(-2)) {
    const minimum = predictions.find((row) => row.key === name).prediction
    const max = Math.min(rims, bases)
    const room = document.createElement('div')
    room.innerHTML = `<h3>${name} deposit · ${sherds} sherds</h3>
      <p>${whole} whole · ${rims} rims · ${bases} bases</p>
      <div class="pottery-jars" aria-hidden="true"></div>
      <label>${name} rim–base pairs
        <input type="range" min="0" max="${max}" value="${max}">
      </label>
      <output></output>`
    view.querySelector('.pottery-rooms').append(room)
    const input = room.querySelector('input')
    function draw() {
      const pairs = Number(input.value)
      room.querySelector('.pottery-jars').innerHTML =
        jar('whole').repeat(whole) +
        jar('pair').repeat(pairs) +
        jar('rim').repeat(rims - pairs) +
        jar('base').repeat(bases - pairs)
      room.querySelector('output').textContent =
        `${pairs} pairs · ${whole + rims + bases - pairs} jars · minimum ${minimum}`
    }
    input.oninput = draw
    reset.push(() => {
      input.value = max
      draw()
    })
    draw()
  }
  view.querySelector('button').onclick = () => reset.forEach((fn) => fn())
}
