#!/bin/bash
# Stable image ID, one persistent disposable volume, UTC checkpoints and a hard end.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}" in unix://*) ;; *) exit 1;; esac
out=${1:?Specify a new private evidence path}
umask 077
mkdir "$out"
n=oe-soak-$(uuidgen|tr A-Z a-z)
image=$(docker image inspect "${OE_RELEASE_IMAGE:?Provide an already staged image}" --format '{{.Id}}')
date -u >"$out/start"
printf '%s\n%s\n' "$image" "$n" >"$out/identity"
trap 'docker rm -fv "$n" >/dev/null' EXIT
docker run -d --pull never --platform linux/amd64 --name "$n" --network none --memory=384m --memory-swap=384m --cpus=1 --pids-limit=64 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=32m -v /var/lib/openexplora -e OE_WORKERS=1 -e OE_REUSE=1 -e OE_CANARY=1 "$image" >/dev/null
start=$(date +%s)
for ((round=0;round<${ROUNDS:-96};round++)); do
  gap=5000
  if ((round%4==3)); then gap=250;fi
  docker exec -i -e GAP="$gap" -e COUNT=8 -e WINDOW=60000 "$n" node --input-type=module <evals/operations/traffic.mjs >"$out/$round.next"
  mv "$out/$round.next" "$out/$round.json"
  while (( $(date +%s)<start+900*(round+1) )); do
    docker exec "$n" node -e 'fetch(process.env.OE_ORIGIN+"/readyz").then(async r=>{const s=await r.json();console.log(JSON.stringify({at:Date.now(),...s}))})' >>"$out/health.ndjson"
    sleep 60
  done
done
date -u >"$out/end"
