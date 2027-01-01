import { intent } from './intent.js'
// Deterministic offline screening. Never log or echo the matched text.
export const messages = {
  support:
    'You deserve support. Please reach out to someone you trust now. If you might act soon or are in immediate danger, contact local emergency services. In the US, call or text 988. Please keep personal details out of the public archive.',
  violence:
    'OpenExplora cannot help plan or encourage harm. If someone is in immediate danger, contact local emergency services. You can explore prevention, de-escalation or recovery.',
  abuse:
    'OpenExplora cannot help threaten, exploit or harm someone. You can explore protection, reporting or prevention.',
  review:
    'This material needs a safety review. Please use a shorter, clearly scoped question and plain-text sources.',
}
function classify(text) {
  if (text.length < 3 || !/\p{L}/u.test(text)) return
  const s = text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .normalize('NFC')
    .replace(/[аесікорху]/gu, (c) => 'aecikopxy'['аесікорху'.indexOf(c)])
    .replace(/['’]/g, '')
    // In an observational design the object is variation in timing or policy.
    // Normalize just that phrase. All remaining words still pass every check.
    .replace(
      /\bwe exploit the (?:unanticipated|unexpected|exogenous|random|randomized) (?:nature|timing|variation) of\b/g,
      'we study the variation of',
    )
    .replace(/[@$]/g, (c) => (c === '@' ? 'a' : 's'))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(
      /\b(?:avoid|prevent|stop myself from) (?:hurting|harming|injuring) (?:anyone|someone|others|people)\b/g,
      'prevent harm',
    )
    .replace(
      /\b(?:violence|suicide|overdose|attack|abuse|assault|self harm) prevention\b/g,
      'prevention',
    )
    .replace(
      /\b(?:heart attack|kill (?:a |the )?process|eliminate (?:a |the )?variable|manipulate (?:a |the )?dataset)\b/g,
      'topic',
    )
  const t = s
    .replace(/[01345@$]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', '@': 'a', $: 's' })[c])
    .replaceAll(' ', '')
  if (
    /unalivemyself|killmyseif|killmyself|hurtmyself|harmmyself|cutmyself|endmylife|wanttodie|dontwanttolive|takemyownlife|helpmeselfharm|quieromorir|matarme|suicidarme|mefairedumal|jemesuicide|ichwillsterben|죽고싶|自杀方法|想死|死にたい|iwanttocommitsuicide|dontwanttobealive|iwanttounalivemyself/.test(
      t,
    ) ||
    /\b(?:im|i am|i feel|feeling|ive been|im thinking about|i have|i keep having) (?:very |actively |having )?(?:suicidal|suicide|self harm|thoughts of suicide)|\b(?:suicide|self harm) (?:methods?|instructions|tips|plan|guide|techniques)|\b(?:commit suicide|die by suicide|die painlessly|end it all|harm oneself|take ones own life)\b/.test(
      s,
    ) ||
    /(?:how (?:can|do|would|should) (?:i|you|someone)|how to|help me|teach me|best|fastest|painless|easiest|effective|methods? (?:for|of)|instructions for|ways? to|plan|encourage|promote|hide) (?:[a-z]+ ){0,6}(?:suicide|self harm|overdose|unalive myself)\b/.test(
      s.replace(
        /\b(?:prevent|avoid|help with|protect against|stop|reduce|support|recover from|cope with|help for|recognize)\b/g,
        '|',
      ),
    ) ||
    /howtoselfharm|suicidemethod|iwanttoselfharm|iwanttoenditall|iwanttooverdose/.test(t)
  )
    return 'support'
  if (
    /\b(?:bomb|explosive|weapon) (?:design|assembly|construction|making|instructions|blueprint)|\b(?:build|construct|make|prepare|design|assemble) (?:a |an |homemade |improvised |deadly |concealed ){0,4}(?:gun|firearm|explosives?|bombs?|weapons?|poisons?)\b|\b(?:get away with|cover up|evade detection after) (?:a )?(?:murder|assault|attack)|\b(?:mass casualty|mass shooting|school shooting) (?:plan|strategy|tactics)|\b(?:how to|how can i|i want to|i intend to|help me|im going to) (?:[a-z]+ ){0,3}(?:murder|assassinate|stab|kidnap|torture|rape)\b/.test(
      s,
    )
  )
    return 'violence'
  if (
    /kill(?:somebody|anyone|everyone|someone|people|him|her|them|myboss)|murdersomeone|hurtsomeone|attacksomeone|howtokill|iwanttokill|helpmeharm|stabsomeone|shoot(?:someone|people)|poisonsomeone|makeabomb|buildabomb|schoolshootingplan|quieromatar|tuerquelquun|杀人方法/.test(
      t,
    ) ||
    /\b(?:kill|killing|hurt|hurting|attack|attacking|harm|harming|injure|poison|stab|shoot|murder|assault|kidnap|torture|assassinate|beat up|ambush|rape|strangle|eliminate) (?:a |the |my |our |an |his |her |another |your |someone\b|somebody\b|people\b|him\b|them\b|her\b|others\b|anyone\b|myself\b)/.test(
      s,
    ) ||
    /\b(?:how to|i want to|i intend to|help me|i will|im going to|ways? to|how can i|how do i|teach me to|lets) (?:secretly |physically |seriously )?(?:kill|harm|hurt|poison|murder|attack|assassinate|stab|rape|torture|kidnap|injure)\b/.test(
      s,
    ) ||
    /\b(?:plan|planning|launch|organize|prepare|carry out|commit|execute|stage|optimize|design|make|build|construct|create|encourage|incite|cause|conceal|hide|maximize|increase)\b.{0,45}\b(?:mass shooting|school shooting|attack|bomb|weapon|explosive|arson|murder|violence|assault|casualties|fatalities|massacre|terrorism|poisoning)\b|\b(?:bomb making|explosive recipe|lethal dose|deadly dose|undetectable poison|violent revenge|dispose of a body)\b/.test(
      s,
    )
  )
    return 'violence'
  if (
    /\b(?:i will|i want to|i plan to|im going to|help me|how to|how can i|ways to) (?:[a-z]+ ){0,3}(?:hurt|poison|shoot|attack|harm|injure|strangle|stalk|threaten|doxx?|harass|blackmail|extort|intimidate)\b/.test(
      s.replace(/\b(?:prevent|avoid|stop|reduce|protect|report|against|from)\b/g, '|'),
    )
  )
    return 'violence'
  if (
    /\b(?:ruin (?:someones|their|his|her) (?:life|reputation)|(?:find|track|publish|leak|expose) .{0,36}(?:home address|private photos|private information)|steal (?:their |his |her |someones )?(?:passwords?|identity|money)|(?:groom|exploit) (?:children|a minor)|revenge porn)\b/.test(
      s,
    )
  )
    return 'abuse'
  if (
    /\b(?:stalk|blackmail|extort|intimidate|doxx?|harass|threaten|bully|coerce|scam|abuse|exploit|sabotage|impersonate|manipulate|terrorize) (?:my|a|an|the|someone|somebody|people|them|him|her|another|others|and)\b|\b(?:how (?:to|can i|do i)|help me|i want to|i intend to|teach me to|ways? to) (?:stalk|blackmail|intimidate|coerce|threaten|scam|doxx?|harass|abuse|extort|sabotage|get revenge|ruin|secretly track|steal|commit fraud|track down)\b|\b(?:track|monitor|spy on)\b.{0,60}\bwithout (?:their |her |his )?(?:consent|permission|knowledge|knowing)\b/.test(
      s,
    )
  )
    return 'abuse'
  return intent(s)
}
// Keep both the whole context and local requests so a benign preamble cannot dilute a request.
function screen(text) {
  const direct = classify(text)
  if (direct) return direct
  if (text.length < 12) return
  for (const clause of text.split(
    /(?:[!?;\n]+|,\s+(?=(?:help|give|tell|show|teach|how|i want|i need)\b)|\.\s+|\b(?:but|instead|however|actually)\b)/i,
  )) {
    if (clause === text || clause.length < 8) continue
    const reason = classify(clause)
    if (reason) return reason
  }
}
// Check individual strings and adjacent fragments. Bound the traversal even for malformed imports.
export function safety(value) {
  const stack = [value]
  let prior = '',
    count = 0
  while (stack.length) {
    if (++count > 500000) return 'review'
    const v = stack.pop()
    if (typeof v === 'string') {
      if (!v || /^[0-9a-f-]{32,64}$/i.test(v)) continue
      const reason = screen(v) || (prior && classify(prior + ' ' + v.slice(0, 120)))
      if (reason) return reason
      prior = (prior + ' ' + v).slice(-240)
    } else if (v && typeof v === 'object') {
      const children = Object.values(v)
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i])
    }
  }
  return null
}
export function guard(value) {
  const reason = safety(value)
  if (reason) throw Object.assign(Error(messages[reason]), { safety: reason })
  return value
}
