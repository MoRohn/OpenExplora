#!/bin/bash
# Profiles disposable synthetic work only. No ports, customer data or persistent mounts.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}" in unix://*) ;; *) exit 1;; esac
out=${1:?New private evidence directory}
umask 077
mkdir "$out"
n=oe-profile-$(uuidgen|tr A-Z a-z)
trap 'docker rm -fv "$n" >/dev/null' EXIT
docker run -d --platform linux/amd64 --name "$n" --network none --memory=384m --memory-swap=384m --cpus=1 --pids-limit=64 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=32m -v /var/lib/openexplora -e OE_WORKERS=1 -e OE_REUSE=1 -e OE_CANARY=1 --pull never "${OE_RELEASE_IMAGE:?Provide local test image}" node --heap-prof --heap-prof-interval=65536 --heap-prof-dir=/var/lib/openexplora --max-old-space-size=128 server.mjs --public >/dev/null
docker exec "$n" sh -c '
while true;do
  pss=$(awk "/^Pss:/{s+=\$2} END{print s+0}" /proc/[0-9]*/smaps_rollup 2>/dev/null || true)
  cd /sys/fs/cgroup
  echo "$(date +%s) ${pss:-0} $(cat memory.current) $(cat memory.peak) $(awk "/^(anon|file|kernel) /{print \$2}" memory.stat|xargs) $(head -1 memory.pressure) $(head -1 cpu.pressure)"
  sleep 1
done' >"$out/memory.txt" &
sampler=$!
for round in 1 2 3;do
 docker exec -i -e GAP=1600 -e COUNT=4 -e WINDOW=10000 "$n" node --input-type=module <evals/operations/traffic.mjs >"$out/$round.json"
 sleep 8
 docker exec "$n" node -e 'fetch(process.env.OE_ORIGIN+"/readyz").then(r=>r.json()).then(d=>console.log(JSON.stringify(d)))' >>"$out/idle.ndjson"
done
docker exec "$n" sh -c 'cat /sys/fs/cgroup/memory.events; cat /sys/fs/cgroup/memory.stat' >"$out/metrics"
docker stop -t 30 "$n" >/dev/null
wait "$sampler" || true
docker cp "$n:/var/lib/openexplora/." "$out/sample"
