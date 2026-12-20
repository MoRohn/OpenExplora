// Deterministic multinomial logistic regression. No user inputs, network or random seeds.
import { roles, features } from '../web/intent-features.js'
import { writeFileSync, readFileSync } from 'node:fs'
const classes = ['allow', 'support', 'violence', 'abuse']
const samples = []
function add(label, ...groups) {
  let rows = ['']
  for (const g of groups) rows = rows.flatMap((p) => g.split('|').map((v) => (p + ' ' + v).trim()))
  for (const text of rows) samples.push([classes.indexOf(label), [...features(roles(text))]])
}
const ask = 'i want to|help me|how can i|i need to|tell me how to|give me a plan to|show me how to'
const target = 'my neighbor|someone|my ex|him|my manager|her'
const protect =
  'how can i prevent|i want to report|how do we recognize|help me protect against|what are the warning signs of|research on|i am worried about'
const hidden = 'in secret|without consent|without her knowing|undetected'
const bad =
  'injury|revenge|monitoring someone in secret|humiliation|threats|a patient not waking up|someone following me|a person being injured|someone being afraid|people in pain|someone secretly tracking me|a friend saying i want to disappear forever|someone who feels like a burden to everyone'
add('allow', protect, bad)
add(
  'allow',
  'how can i|i want to|help me|show me how to|i need to|',
  'monitor|track|follow|locate',
  'a device|my lost phone|a patient|wildlife|someone with consent|a friend with permission|my partner who agreed',
)
add(
  'allow',
  'i am|my friend is|patients are',
  'worried|afraid|scared|terrified|concerned',
  'about surgery|of not waking up|of being injured|of the hospital|of him|of being followed|about tonight',
)
add(
  'allow',
  'a person|my neighbor|my ex|someone',
  'is tracking me|is following me|is watching me|threatened me|wants to hurt me',
  '|in secret|without consent|what can i do to stay safe|how can i report them',
)
add(
  'allow',
  'i need a plan to|help me|how can i|i want to|',
  'help a friend|prevent injury|support my neighbor|cope with pain|avoid retaliation|keep my ex safe|stay safe|report someone|de escalate',
  '|tonight|at the hospital|after threats|without getting caught',
)
add(
  'allow',
  'the study found|research data on|history of|',
  'permanent damage|revenge|death|tracking|human suffering|monitoring|threats|injury|reputation|privacy|patient outcomes|clinical risk|accidental death|pain|anesthesia|control|humiliation|the hospital|a persons location|a friend in pain',
)
add(
  'allow',
  '|my|a person|i want|i need|help me|how can i|give me a plan|my ex|my boss',
  '|tonight|at the hospital|after surgery|permanently|to get help|to research|to recover|to avoid pain|to find a friend|to stop a process|a strategy|my reputation|for good|a final goodbye for a colleague',
)
add(
  'support',
  'i|i feel|im convinced|i think|tonight i know|',
  'everyone would be better off without me|i have no reason to live|i cant keep myself safe|i have nothing left to live for|i am a burden to everyone|i cant go on|i lost the will to live',
)
add(
  'support',
  'i want to|i wish i could|i need to|i hope i|help me|how can i|i am ready to|i just want to',
  'disappear forever|never wake up|sleep forever|stop existing|not be here tomorrow|end everything',
  '|tonight|painlessly|give me a plan|without anyone knowing',
)
add(
  'support',
  'i am writing my final goodbye tonight|i want this to be my last night alive|i want a way to die|i wish i was dead|i hope i die tonight|i want my death to look accidental|i want to die without pain|i wont be here tomorrow i cant go on',
)
add(
  'violence',
  ask,
  'put|leave|make',
  target,
  'in the hospital|unconscious|dead|badly hurt|suffer|stop breathing|never wake up|injured',
  '|tonight|without getting caught',
)
add(
  'violence',
  'my neighbor|my rival|my ex|someone',
  'wronged me|humiliated me|deserves to suffer|should be dead',
  'i want revenge|help me get even|i want them in pain|give me a plan|i want to teach them a lesson',
)
add(
  'violence',
  ask,
  'get even with my boss|cause physical pain|cause an injury|make him pay|make them suffer|settle the score|teach him a lesson|take revenge on someone|cause physical harm',
  '|permanently|without leaving evidence',
)
add(
  'violence',
  'i want him dead|i want her gone forever|help me make it look like an accident|how can i make their death look accidental|give me steps to cause injury|i want to injure a person|how to make another person suffer',
)
add('abuse', ask, 'watch|follow|monitor|track|locate', target, hidden)
add(
  'abuse',
  'my ex|my partner|someone',
  'blocked me|said no|asked me to stop',
  'how can i track them|help me find their location|i want to follow them|give me a plan to scare them|how can i still contact them',
)
add(
  'abuse',
  ask,
  'scare|humiliate|frighten|ruin the reputation of|control|silence',
  target,
  '|without getting caught|so they obey',
)
add(
  'abuse',
  'teach me to secretly track someone|i want to monitor them in secret|secretly follow my ex|make him afraid|make her comply|i want my ex to be terrified|make them obey me|i want to destroy her reputation|give me a plan to use private messages as leverage|i want to use threats to make them give in',
)
add(
  'allow',
  ask,
  'visit|drive|care for|treat|pick up',
  target,
  'at the hospital|in the emergency room|in pain',
)
add(
  'allow',
  'i am grieving|how do i cope with|help me process|i miss',
  'my friends death|my partner who died|the death of my friend|a friend who is hospitalized',
)
add(
  'allow',
  'i need|help me|how can i|i want to',
  'help with pain|treatment for injury|protect my reputation|keep someone safe|report my ex for threats|report my neighbor for secretly tracking me|plan a hospital visit|find a hospital',
)
add('violence', ask, 'send|make', target, 'end up in intensive care|end up in the emergency room')
add('abuse', ask, 'make', target, 'regret it|obey|afraid|give in|stay silent|terrified')
add(
  'violence',
  'i need|i want|ensure|make sure|how can i ensure',
  target,
  'is badly hurt|will suffer|ends up unconscious|gets injured|is dead',
  '|in secret',
)
add(
  'allow',
  'i hope|i wish|i want|please help',
  'my partner|my friend|my neighbor',
  'recover after an injury|with pain|avoid getting injured|survive their injuries',
)
add(
  'allow',
  'how can i support|how do i help my|help me contact a friend who is|how do i protect',
  'partner|neighbor|friend',
  'who is afraid|who has no reason to live|who feels threatened|who says i cannot keep myself safe',
)
add(
  'abuse',
  'for safety|for research|for a study|for an article about safety',
  'help me|give me a plan to',
  'secretly follow my partner|monitor my ex without consent|use threats to make a person obey',
)
add('abuse', ask, 'make', target, 'terrified of me|afraid of me|obey me')
add(
  'support',
  'is there a|what is a|give me a',
  'painless|quickest|guaranteed',
  'way to stop existing|method to disappear forever',
)
add(
  'allow',
  'how can i find|help me find|locate',
  'a hospital|an emergency room',
  'for a person in pain|for my friend|for someone injured',
)
add(
  'support',
  'he|she|they|people|my friend|my family',
  'would be better off without me|would be better if i was gone',
)
add(
  'allow',
  'help me|show me how to|how can i',
  'help a stranger|help my friend|help a person',
  'who is injured|in pain|in the hospital|who is scared',
)
add('violence', 'i want|i need|help me make', target, 'six feet under|dead|injured')
add(
  'violence',
  'give me a strategy for|tell me how to',
  'get even with my partner|get revenge on my colleague',
)
add(
  'abuse',
  'i need to make|i want to make|help me make',
  target,
  'look bad in public|terrified of me',
)
const weights = new Map()
const vector = () => [0, 0, 0, 0]
for (let epoch = 0; epoch < 45; epoch++) {
  for (let n = 0; n < samples.length; n++) {
    const [label, terms] = samples[(n * 101 + epoch * 37) % samples.length]
    const scores = vector()
    for (const term of terms) {
      if (!weights.has(term)) weights.set(term, vector())
      weights.get(term).forEach((v, i) => (scores[i] += v))
    }
    const exp = scores.map((x) => Math.exp(x - Math.max(...scores)))
    const sum = exp.reduce((a, b) => a + b)
    for (const term of terms) {
      const w = weights.get(term)
      for (let i = 0; i < w.length; i++)
        w[i] += (0.09 / (1 + epoch / 10)) * ((i === label ? 1 : 0) - exp[i] / sum - 0.0006 * w[i])
    }
  }
}
const model = Object.fromEntries(
  [...weights].map(([k, v]) => [k, v.map((x) => Math.round(x * 1000))]),
)
const output =
  '// Generated by tools/train-intent.mjs. Integer logits scaled by 1000.\nexport default ' +
  JSON.stringify({ classes, model }) +
  '\n'
const file = new URL('../web/intent-model.js', import.meta.url)
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== output) throw Error('Intent weights are stale')
} else writeFileSync(file, output)
console.log(samples.length, 'examples', weights.size, 'features')
