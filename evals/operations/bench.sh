#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}" in unix://*) ;; *) exit 1;; esac
: "${OE_RELEASE_IMAGE:?Use a reviewed local linux/amd64 image}"
n=oe-bench-$(uuidgen|tr A-Z a-z)
trap 'docker rm -fv "$n" >/dev/null' EXIT
docker run -d --pull never --platform linux/amd64 --name "$n" --network none --memory=384m --memory-swap=384m --cpus=1 --pids-limit=64 --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:size=32m -v /var/lib/openexplora -e OE_WORKERS="${OE_WORKERS:-1}" -e OE_REUSE="${OE_REUSE:-0}" -e OE_CANARY="${OE_CANARY:-0}" "$OE_RELEASE_IMAGE" >/dev/null
docker exec -i -e MIX="${MIX:-mixed}" -e GAP="${GAP:-5000}" -e COUNT="${COUNT:-10}" -e WINDOW="${WINDOW:-60000}" "$n" node --input-type=module <evals/operations/traffic.mjs
