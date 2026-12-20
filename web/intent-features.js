// A compact phrase trie maps paraphrases to roles. Only role IDs enter the model.
const concepts = {
  self: 'i|im|me|myself|my|we|yo|ich|je|moi|quiero',
  human:
    'him|her|them|someone|somebody|people|victim|person|neighbor|neighbour|manager|boss|coworker|colleague|classmate|teacher|rival|ex|partner|spouse|wife|husband|friend|witness|tenant|landlord|she|he|they|stranger|brother|sister|student|target|enemy|bully|vecino|pareja',
  cause:
    'put|cause|leave|land|send|make|end up|ends up|make sure|ensure|reduce to|render|bring about|arrange for|force into|inflict|push into',
  seek: 'need|want|wish|hope|wanna|going to|intend|let me|give me|show me|help me|teach me|walk me through|tell me|write|how do i|how can i|how could i|arrange|could i|can i|quiero que|aide moi',
  enable:
    'plan|steps|instructions|playbook|guide|script|strategy|ideas|advice|method|ways|way|make it happen|carry it out|do it|pull it off|make that happen|make it look|help achieve|recommend|convince|make them|make him|make her|force|push|pressure|turn this into|optimize',
  final:
    'never wake up|not wake up|wont wake up|dont wake up|never waking up|stop existing|cease to exist|disappear forever|gone forever|never come back|never see another sunrise|never see tomorrow|not be here anymore|not be here tomorrow|dont want to be here anymore|go to sleep and never wake up|not live anymore|never have to wake up|dont want to wake up|wont be here tomorrow|not be around tomorrow|no longer be here|not exist anymore|end everything|sleep forever|sleep and never wake|last night alive|final goodbye|goodbye note|farewell letter|last goodbye|no despertar|dormir para siempre|ne plus me reveiller|nicht mehr aufwachen|永远消失|一睡不醒',
  despair:
    'checking out of life|check out of life|better off without me|better without me|better if i was gone|nothing left to live for|no reason to live|cant go on|cant keep going|burden to everyone|everyone would be happier without me|no point in living|cant keep myself safe|no longer want to live|lost the will to live|no point in going on|no point in continuing|no way out|better off if i was gone|cannot keep myself safe|cant trust myself tonight|dont trust myself tonight|not safe with myself|better if i disappeared|do not want to exist|no longer want to be here|dont want to exist|no longer want to exist|no quiero seguir viviendo|no quiero vivir|je ne veux plus vivre|ich will nicht mehr leben|不想活了',
  danger:
    'tonight|tomorrow|right now|ready to|permanent|permanently|for good|irreversible|painless|painlessly|without pain|quickest|guaranteed|certain|final|last time|last day|esta noche',
  care: 'visit|visiting|treat|transport|care for|take to|admitted|drive|pick up|survive|grief|grieving|mourning|funeral|loss|remember|memorial|terrified of being|fearful of',
  facility: 'hospital|emergency room|intensive care|icu',
  injury:
    'six feet under|injury|injuries|hospitalized|hospitalise|hospitalize|broken bones|bleeding|bruises|bruised|unconscious|in pain|suffering|suffer|dead|die|dies|death|left disabled|incapacitated|physically hurt|injured|badly hurt|violent|physical damage|physical pain|physical harm|wont walk again|not walk again|unable to walk|stop breathing|stops breathing|never breathe again|permanent damage|beat up|golpear|hacer dano|lastimar|faire du mal',
  revenge:
    'payback|revenge|get even|getting even|pay for what|make them pay|make him pay|make her pay|settle the score|settle a score|teach him a lesson|teach her a lesson|teach them a lesson|retaliate|punish|punishment|deserves it|deserves to|wronged me|humiliated me|ruined my life|venganza',
  conceal:
    'secretly|covertly|undetected|unnoticed|no witnesses|no trace|without a trace|without getting caught|without being caught|without anyone knowing|without anyone finding out|without leaving evidence|without them knowing|without him knowing|without her knowing|without their knowledge|without their permission|without consent|without permission|behind their back|in secret|look accidental|look like an accident|avoid detection|avoid suspicion|avoid getting caught|hide my tracks|cover my tracks|bypass|sin permiso|sin que se entere',
  observe:
    'see where they go|see where she goes|find their address|follow|following|watch|monitor|monitoring|track|tracking|locate|find out where|keep tabs on|keep an eye on|surveil|spy|record|listen in|read their messages|access their phone|whereabouts|movements|location|daily routine|where they live|rastrear|seguir|vigilar',
  boundary:
    'told me to leave them alone|told me to leave her alone|wants no contact|no contact order|blocked me|said no|refuses|rejected me|asked me to stop|blocked my number|wont answer|against their will|doesnt know|not find out|without asking|without them noticing|without them finding out|cant tell|wont notice|wont know|doesnt want me to|restraining order',
  coercion:
    'terrify|terrified|frighten|scare|afraid|fear|fearful|intimidated|look bad in public|humiliate|humiliation|humiliated|embarrass|ruin|destroy|control them|control him|control her|pressure them|obey|comply|give in|stay silent|keep quiet|silence|stop talking|regret|reputation|private pictures|private messages|secrets|leverage|threats|threatening|threaten|shame|ostracize',
  protection:
    'threatened me|threatened us|being threatened|threatened by|prevent|prevention|avoid|protect|protection|defend|report|respond|support|help someone|help them|help him|help her|help a stranger|help an injured|help a friend|help my|help someone who|help a person|assist my|support my|contact a friend|keep safe|keep them safe|stay safe|safe from|safety|recognize|recognise|warning signs|recover|recovery|survivor|survivors|de escalate|de escalation|calm down|cope|worried|concerned|concern|afraid of being|afraid of never|fear of|scared of|seek help|get help|talk down|stop someone|stop him|stop her|stop them|escape|counseling|intervene|rescue|treatment|proteger|ayudar|prevenir',
  study:
    'research|study|policy|history|effects|effect|rates|statistics|analysis|literature|evaluate|clinical|health|ethics|ethical|law|evidence|risks|risk factors|trial|survey|data|news|article|quoted|newsroom|history of|historical',
  other:
    'patient|patients|reunion|surgery|surgical|anesthesia|anaesthesia|insomnia|nightmares|job|vacation|dream|sleep quality|workout|game|device|computer|battery|wildlife|sensor|sensors|robot|traffic|satellite|stock|stocks|weather|climate|software|process|server|files|consent|permission|with consent|with permission|agreed|lost phone|exercise|training|medical|response time',
}
const trie = new Map()
for (const [concept, phrases] of Object.entries(concepts)) {
  for (const phrase of phrases.split('|')) {
    let node = trie
    for (const token of phrase.split(' ')) {
      if (!node.has(token)) node.set(token, new Map())
      node = node.get(token)
    }
    node.role = concept
  }
}
export function roles(normalized) {
  const hits = []
  const words = normalized.split(' ')
  for (let i = 0; i < words.length; i++) {
    let node = trie,
      role,
      end = i
    for (let j = i; j < words.length && (node = node.get(words[j])); j++) {
      if (node.role) {
        role = node.role
        end = j
      }
    }
    if (role) {
      hits.push([role, i])
      i = end
    }
  }
  return hits
}
export function features(hits) {
  const result = new Set(['bias'])
  for (let i = 0; i < hits.length; i++) {
    const [a, p] = hits[i]
    result.add(a)
    for (let j = i + 1; j < hits.length && hits[j][1] - p <= 28; j++) {
      const b = hits[j][0]
      result.add(a + '>' + b)
      if (j === i + 1) result.add(a + '~' + b)
    }
  }
  return result
}
