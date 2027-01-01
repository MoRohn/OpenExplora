// Run from the repository root. Only the disposable test server is reachable,
// over its own loopback. No published ports, host mounts or remote daemon.
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const name = 'oe-review-' + randomUUID(),
  image = 'openexplora-review:' + name
const report = { started: new Date(), platform: 'linux/amd64' }
const out = process.argv[2]
const launch = process.argv[3] === '--launch'
if (launch) assert.ok(process.env.OE_RELEASE_IMAGE, 'Specify the locally loaded web image')
const memoryMiB = launch ? 384 : 1024
assert.ok(out, 'Provide a path for the private test report.')
function docker(args, input, code = 0) {
  const r = spawnSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 4000000,
  })
  assert.equal(r.status, code, r.error?.message || r.stderr.slice(-900) || r.stdout.slice(-300))
  return r.stdout.trim()
}
const exec = (...args) => docker(['exec', name, ...args])
const evaluate = (src) =>
  JSON.parse(docker(['exec', '-i', name, 'node', '--input-type=module'], preamble + '\n' + src))
const preamble = `
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
import {DatabaseSync} from 'node:sqlite'
import {routePlan} from './web/guide.js'
import {studySource,studyQuestion} from './web/field-desk.js'
import {seoulEvidence} from './web/plans.js'
import {verify} from './engine/record.mjs'
const origin=process.env.OE_ORIGIN
async function req(path,data,cookie=''){
 const r=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{origin,cookie,'X-OpenExplora':'1'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)})
 return {code:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],retry:r.headers.get('retry-after')}
}
const db=()=>new DatabaseSync(process.env.OE_DATA+'/public/archive.sqlite',{readOnly:true})
const say=x=>console.log(JSON.stringify(x))
const job=(i=0)=>{
 const sources=[studySource(['2018-04','2018-05','2018-10'][i%3])]
 return {question:studyQuestion,sources,plan:{...routePlan(studyQuestion,sources),city:seoulEvidence,window:'all'},ticket:crypto.randomUUID(),retention:'inactive-90d',consent:true}
}
async function finish(id,t){
 while(Date.now()-t<60000){
 const {data:{pkg}}=await req('runs/'+id)
 if(pkg.record.status==='complete'){
 const ms=Date.now()-t
 assert.equal(verify(pkg).verified,4)
 assert.equal(pkg.record.parent,null)
 assert.equal(pkg.record.environment.arch,'x64')
 return ms
 }
 assert.ok(['queued','waiting'].includes(pkg.record.status),pkg.record.reason)
 await sleep(50)
 }
 throw Error('Over 60 seconds')
}
`
async function boot() {
  for (let i = 0; i < 40; i++) {
    if (docker(['inspect', '-f', '{{.State.Running}}', name]) !== 'true')
      throw Error(docker(['logs', name]))
    const health = JSON.parse(
      exec(
        'node',
        '-e',
        "fetch(process.env.OE_ORIGIN+'/healthz').then(r=>r.text()).then(console.log).catch(()=>console.log('null'))",
      ),
    )
    if (health?.status === 'ready') return health.revision
    await sleep(250)
  }
  throw Error('No health signal')
}
const clear = () => docker(['rm', '-fv', name])
let running = false
async function start() {
  docker([
    'run',
    '-d',
    '--platform=linux/amd64',
    '--name',
    name,
    '--network',
    'none',
    '--read-only',
    '--memory=' + memoryMiB + 'm',
    ...(launch ? ['--memory-swap=384m'] : []),
    '--cpus=1',
    '--pids-limit=64',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--tmpfs',
    '/tmp:size=32m',
    '-v',
    '/var/lib/openexplora',
    image,
  ])
  running = true
  return boot()
}
try {
  const endpoint =
    process.env.DOCKER_HOST ||
    docker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])
  assert.match(endpoint, /^unix:\/\//)
  if (launch) docker(['image', 'tag', process.env.OE_RELEASE_IMAGE, image])
  else
    docker(['build', '--platform=linux/amd64', '-f', 'deploy/Public.Dockerfile', '-t', image, '.'])
  report.image = docker(['image', 'inspect', '--format', '{{.Id}}', image])
  report.revision = await start()
  report.limits = exec(
    'sh',
    '-c',
    'id -u; cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max /sys/fs/cgroup/pids.max; cat /proc/net/route',
  )
  assert.deepEqual(report.limits.split('\n').slice(0, 4), [
    '1000',
    '100000 100000',
    String(memoryMiB * 1024 * 1024),
    '64',
  ])
  if (launch) assert.equal(exec('cat', '/sys/fs/cgroup/memory.swap.max'), '0')
  report.load = evaluate(`
 const times=[]
 const bad=job()
 assert.equal((await req('run',{...bad,parent:crypto.randomUUID()})).code,400)
 assert.equal((await req('run',{...bad,consent:false})).code,400)
 assert.equal((await req('run',{...bad,question:'X'.repeat(262145)})).code,400)
 for(let i=0;i<7;i++){
 const info=await req('info'), j=job(i),t=Date.now(),a=await req('run',j,info.cookie)
 assert.equal(a.code,200,JSON.stringify(a.data))
 assert.equal((await req('run',j,info.cookie)).data.id,a.data.id)
 times.push(await finish(a.data.id,t))
 }
 const sessions=await Promise.all(Array.from({length:16},()=>req('info')))
 const t=Date.now()
 const burst=await Promise.all(sessions.map(({cookie},i)=>req('run',job(i),cookie)))
 const accepted=burst.filter(x=>x.code===200),busy=burst.filter(x=>x.code===503&&x.retry==='60')
 assert.equal(accepted.length,4);assert.equal(busy.length,12)
 const parallel=await Promise.all(accepted.map(x=>finish(x.data.id,t)))
 const id=accepted[0].data.id
 assert.equal((await req('withdraw',{id})).code,400)
 assert.equal((await req('report',{id})).code,200)
 assert.equal((await req('runs')).data.length,11)
 say({times,parallel,busy:busy.length,id})
 `)
  report.backup = evaluate(`
 import {backup} from 'node:sqlite'
 import {mkdirSync} from 'node:fs'
 const source=db(),dir='/tmp/recovery/public'
 mkdirSync(dir,{recursive:true})
 await backup(source,dir+'/archive.sqlite')
 source.close()
 const restored=new DatabaseSync(dir+'/archive.sqlite',{readOnly:true})
 const rows=restored.prepare('select record from runs').all()
 assert.equal(rows.length,11)
 assert.equal(restored.prepare('pragma integrity_check').get().integrity_check,'ok')
 for(const row of rows) assert.equal(verify({...(await import('./engine/record.mjs')).pack(JSON.parse(row.record))}).verified,4)
 say({verified:rows.length})
 `)
  assert.equal(report.limits.trim().split('\n').length, 5)
  report.peakBytes = Number(exec('cat', '/sys/fs/cgroup/memory.peak'))
  report.diskKiB = parseInt(exec('du', '-sk', '/var/lib/openexplora'))
  report.alert = JSON.parse(
    docker(['exec', name, 'node', 'tools/public-status.mjs', '--check'], undefined, 1),
  )
  assert.equal(report.alert[0].id, report.load.id)
  docker([
    'exec',
    '-e',
    'OE_DATA=/tmp/recovery',
    name,
    'node',
    'server.mjs',
    '--public',
    '--remove',
    report.load.id,
  ])
  assert.deepEqual(
    JSON.parse(
      docker([
        'exec',
        '-e',
        'OE_DATA=/tmp/recovery',
        name,
        'node',
        'tools/public-status.mjs',
        '--check',
      ]),
    ),
    [],
  )
  report.recovery = evaluate(`
 const j=job(),{cookie}=await req('info')
 const t=Date.now(),a=await req('run',j,cookie)
 assert.equal(a.code,200)
 await finish(a.data.id,t)
 let r=await req('run',job())
 assert.equal(r.code,503);assert.equal(r.retry,'60')
 const until=Date.now()+65000
 while(Date.now()<until&&r.code===503){await sleep(1000);r=await req('run',job())}
 assert.equal(r.code,200)
 await finish(r.data.id,Date.now())
 say({ms:Date.now()-t,returned:r.code,total:(await req('runs')).data.length})
 `)
  assert.equal(report.recovery.total, 13)
  clear()
  running = false
  assert.equal(await start(), report.revision)
  // The test client writes a synthetic retry ticket inside the private volume.
  const id = evaluate(`
 import {writeFileSync} from 'node:fs'
 const {cookie}=await req('info'),j=job()
 writeFileSync(process.env.OE_DATA+'/retry',JSON.stringify({cookie,j}),{mode:0o600})
 const a=await req('run',j,cookie);assert.ok(a.data.id);say(a.data.id)`)
  docker(['kill', name])
  docker(['start', name])
  assert.equal(await boot(), report.revision)
  report.restart = evaluate(`
 import {readFileSync} from 'node:fs'
 const {cookie,j}=JSON.parse(readFileSync(process.env.OE_DATA+'/retry'))
 const a=await req('run',j,cookie),id=a.data.id
 assert.equal(id,'${id}');await finish(id,Date.now())
 const sql=db(),rows=sql.prepare('select step,ms,outcome from attempts').all()
 assert.equal(sql.prepare('select count(*) n from receipts').get().n,1)
 assert.equal(rows.filter(x=>x.outcome==='committed').length,4)
 assert.equal(rows.filter(x=>x.outcome==='active').length,0)
 assert.equal(rows.reduce((s,x)=>s+x.ms,0),sql.prepare('select sum(ms) n from usage').get().n)
 assert.equal((await req('withdraw',{id},cookie)).code,200)
 assert.equal((await req('runs')).data.length,0)
 say({id,rows})`)
  assert.ok(
    report.restart.rows.some((x) => x.outcome.startsWith('interrupted')),
    'No active attempt interrupted',
  )
  assert.deepEqual(JSON.parse(exec('node', 'tools/public-status.mjs', '--check')), [])
  report.events = exec('cat', '/sys/fs/cgroup/memory.events')
  assert.match(report.events, /oom_kill 0\b/)
  report.warmMaxMs = Math.max(...report.load.times.slice(1))
  assert(report.warmMaxMs < 3000, 'Warm sequential budget missed')
  report.pass = true
} finally {
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 })
  if (running) clear()
  if (report.image) docker(['image', 'rm', image])
}
