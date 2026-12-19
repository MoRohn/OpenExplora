// Run with Node 24.14+ from a trusted OpenExplora checkout, e.g.
// node /path/to/OpenExplora_Evidence_Probe.mjs
// Add --strict to fail if any required ID is lost or the expected result changes.
// Baseline: MoRohn/OpenExplora cb510ffb69d036da87eacc64b92757fe1dbc3c23.
// Synthetic diagnostic adapted from the project's Firth coverage control.
// No network, app, model, archive or installed dependencies needed.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
const local = (p) => import(pathToFileURL(resolve('engine',p)).href)
const {discover,calculate} = await local('research.mjs')
const {contextFor,validateReading} = await local('context.mjs')
const question='Firth station flow'
function probe(pad,fix,reverse=false,days=2) {
 const doc=(label,text)=>({label,text,locator:'test',kind:'Text'})
 const sources=[
   doc('log','Firth station sensor T43 recorded flow in V1 and V2.' + ' Archive copy.'.repeat(pad)),
   doc('catalog','T43 readings in G83. V1 and V2.'),
   doc('data','Dataset,Window,Row,L\nG83,V1,1,6\nG83,V1,2,0\nG83,V2,1,3\nG83,V2,2,3'),
   doc('index','G83 coverage flags refer to notice C44.'),
   doc('legend','C44 considers 0 a valid shutdown in all rows. Edition 1.')
 ]
 if(fix) sources.push(doc('correction','C44 V1 row 2 marked 0 is missing telemetry. Replaces edition 1 for these rows. Edition 2.'))
 if(days>2) {
   // Valid register without padding. Equal group sizes, real units, contiguous row IDs.
   assert.ok(fix && days<=90)
   sources[2].text=['Dataset,Window,Row,L',...['V1','V2'].flatMap((w,j)=>
     Array.from({length:days},(_,i)=>['G83',w,i+1,(j===1?3:i===1?0:6).toFixed(6)].join(',')))].join('\n')
   for(const s of sources) s.text=s.text.replaceAll('V1','FirstQuarter2025').replaceAll('V2','SecondQuarter2025')
 }
 if(reverse) sources.reverse()
 const t=discover(question,sources,{learn:true})
 const c=calculate(sources,t)
 const ctx=contextFor({question,sources},t.selected,c)
 // Mirror the required source list in engine/model.mjs. For this closed
 // fixture, all six documents (five without the correction) are essential.
 const required=[t.route?.site,t.route?.table,t.route?.register,...t.quality,t.crosswalk?.link].filter(Number.isInteger)
 assert.deepEqual([...new Set(required)].sort(),sources.map((_,i)=>i),'Retrieval changed. Inspect before attributing a context loss.')
 const current=c.current?.percent
 const expected=fix?-50:0 // Observed means 6 to 3 (corrected), or 3 to 3.
 assert.equal(current,expected,'Deterministic arithmetic changed.')
 const missing=required.filter(i=>!ctx.ids.includes(i))
 let acceptsCompleteRefs=true
 try {validateReading({direction:fix?'fall':'same',cause:'unknown',refs:required},ctx)}
 catch { acceptsCompleteRefs=false }
 return {rows:2*days,paddingRepeats:pad, corrected:fix,reverse,selected:t.selected.length,packed:ctx.ids.length,percent:current,
  missing:missing.map(i=>sources[i].label).join(', ')||'none',acceptsCompleteRefs}
}
const cases=[probe(0,false),probe(0,true),probe(360,true),probe(360,true,true),probe(385,true),probe(0,true,false,30),probe(0,true,false,90)]
console.table(cases)
if(process.argv.includes('--strict')) assert.ok(cases.every(c=>c.acceptsCompleteRefs && c.missing==='none'),'Required evidence was lost between retrieval and model review.')
