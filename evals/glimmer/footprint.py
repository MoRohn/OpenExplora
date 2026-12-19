"""Sample this benchmark's worker tree only. Darwin rusage_info_v2."""

import ctypes, json, subprocess, sys, time
from pathlib import Path

lib = ctypes.CDLL("/usr/lib/libproc.dylib")
pid = int(sys.argv[1])
out = Path(sys.argv[2])
peak = 0
samples = 0
start = time.monotonic()
while time.monotonic() - start < 480:
    ps = subprocess.check_output(["/bin/ps", "-axo", "pid=,ppid="], text=True)
    pairs = [list(map(int, row.split())) for row in ps.splitlines()]
    if not any(p == pid for p, _ in pairs):
        break
    ids = {pid}
    for _ in range(5):
        ids.update(p for p, parent in pairs if parent in ids)
    footprint = 0
    for p in ids:
        usage = (ctypes.c_uint64 * 128)()
        if not lib.proc_pid_rusage(p, 2, ctypes.byref(usage)):
            footprint += int(usage[9])
    peak = max(peak, footprint)
    samples += 1
    out.write_text(
        json.dumps(dict(peakBytes=peak, samples=samples, lastBytes=footprint))
    )
    time.sleep(0.25)
