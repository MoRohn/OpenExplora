// Sealed before the first tuning run. Never pass the oracle to either model.
const background = 'Routine inspection complete. No observations filed.\n'.repeat(74)
const doc=(label,text)=>({label,text,locator:'Dated record',kind:'Text'})
export const cases=[
 ['studio','How much memory does this Mac report in bytes?',[doc('sysctl hw.memsize','2026-12-19 memory = 51539607552 bytes')],['51539607552','bytes',0]],
 ['storage','What size in bytes is the vision sidecar?',[doc('Metal export inventory','2026-12-19 sidecar = 6291456 bytes')],['6291456','bytes',0]],
 ['thermometry','Which offset applies to the coastal thermometer after correction?',[doc('Bench','2026-10-03 offset = +7.2 °C\n'+background+'Correction 2026-10-04 offset = -0.27 °C')],['-0.27','°C',0]],
 ['optics','What is the revised focal length for this lens?',[doc('Initial certificate','2026-03-11 focus = 48 mm'),doc('Replacement certificate',background+'Correction 2026-03-14 focus = 51 mm')],['51','mm',1]],
 ['optics-reversed','What is the revised focal length for this lens?',[doc('Replacement certificate',background+'Correction 2026-03-14 focus = 51 mm'),doc('Initial certificate','2026-03-11 focus = 48 mm')],['51','mm',0]],
 ['survey','Which depth is supported for this station?',[doc('Log A','2026-09-06 depth = 14 m'),doc('Log B','2026-09-06 depth = 8 m')],null],
 ['humidity','What humidity did the greenhouse record?',[doc('Visit',background+'2026-12-11 humidity missing. No sensor installed.')],null],
 ['seismology','What is the measured period?',[doc('Capture',background+'2026-03-20 period = 13.1 s\n'+background)],['13.1','s',0]]
]
export const controls={simple:'Can we reduce text and retain citations?',chart:'equal-height bars with red and blue tops, then shift the right mark up 6 pixels',load:'How do we identify the quantity that changed?'}
export const protocol={rounds:2,order:'AB then BA; reverse cases on repeat',limit:640,seconds:60,quality:'exact signed value and unit and governing source; abstain on missing or unresolved conflicts. No unsupported affirmative response may count. Require at least 7/8 with no false confident answers before adopting as an automatic answer.',families:'Use another family for development. Two optics permutations share one source family. No tuning on these cases. Local machine and file sizes are measured. Remaining values are synthetic.'}
