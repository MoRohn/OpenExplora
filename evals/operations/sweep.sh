#!/bin/bash
set -euo pipefail
out=${1:?Use a fresh results directory}
mkdir "$out"
for mix in focused deep mixed; do
 MIX=$mix COUNT=10 GAP=5000 WINDOW=60000 bash evals/operations/bench.sh >"$out/$mix.json"
done
COUNT=16 GAP=160 WINDOW=30000 bash evals/operations/bench.sh >"$out/burst.json"
COUNT=20 GAP=2500 WINDOW=60000 bash evals/operations/bench.sh >"$out/overload.json"
