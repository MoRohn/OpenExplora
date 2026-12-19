#!/bin/bash
# Rebuild only in a separate study directory. Keep original texts out of Git.
set -euo pipefail
umask 077
root=${1:?Choose a study folder outside the checkout}
mkdir -p "$root/cases"
root=$(cd "$root" && pwd -P)
cd "$(dirname "$0")/../.."
case "$root/" in "$PWD/"*) echo 'Use an external study folder.' >&2;exit 2;; esac
python=${PYTHON:-python3}
"$python" - "$root" <<'PY'
import json, pathlib, subprocess, sys
for name,d in json.load(open('evals/inquiry/inputs.json')).items():
    path=pathlib.Path(sys.argv[1])/name
    if not path.is_file():
        stage=path.with_suffix('.part')
        subprocess.run(['curl','--proto','=https','--proto-redir','=https','-fLsS','--retry','2','-o',str(stage),d['url']],check=True)
        stage.rename(path)
PY
"$python" evals/inquiry/prepare.py "$root" "$root/cases"
for experiment in run continue; do
 node "evals/inquiry/$experiment.mjs" "$root/cases" --train
 node "evals/inquiry/$experiment.mjs" "$root/cases"
done
for result in audit followup;do
 cmp "docs/inquiry/$result.json" "$root/cases/$result.json"
done
