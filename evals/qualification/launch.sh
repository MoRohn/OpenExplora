#!/bin/bash
# Exercise the web-only launch configuration locally with a disposable CA.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${OE_RELEASE_IMAGE:?Set a local web image tag}"
case "${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}" in
  unix://*) ;;
  *) echo 'Use a local Docker daemon.' >&2; exit 1 ;;
esac
project=oe$(uuidgen | tr -d '-' | tr A-Z a-z)
proxy=$project-proxy
caddy=caddy:2.11.7-alpine@sha256:e70b164da81ef698b3ad19af799ea6086ce6d9e48ed4079eb9fe26f6fbf14ee5
tmp=$(mktemp -d)
compose() { docker compose -p "$project" -f deploy/compose.launch.yaml "$@"; }
cleanup() {
  docker rm -fv "$proxy" >/dev/null 2>&1 || true
  compose down --volumes >&2
  rm -rf "$tmp"
}
trap cleanup EXIT
docker run -i --platform linux/amd64 --rm --network none "$caddy" caddy validate --config - --adapter caddyfile <deploy/openexplora.caddy >&2
compose up -d --wait --wait-timeout 75
test "$(docker network inspect "${project}_private" --format '{{.Internal}}')" = true
test -z "$(docker port "$(compose ps -q explorer)")"
{
  printf '{\n skip_install_trust\n auto_https disable_redirects\n}\n'
  sed '/openexplora\.com {$/a\
    tls internal
' deploy/openexplora.caddy
} > "$tmp/Caddyfile"
docker create --platform linux/amd64 --name "$proxy" --network "${project}_private" \
  --network-alias openexplora.com --network-alias www.openexplora.com "$caddy" >/dev/null
docker cp "$tmp/Caddyfile" "$proxy:/etc/caddy/Caddyfile"
docker start "$proxy" >/dev/null
for i in {1..30}; do
  if docker exec "$proxy" test -s /data/caddy/certificates/local/openexplora.com/openexplora.com.crt; then break; fi
  sleep 1
done
docker exec "$proxy" cat /data/caddy/pki/authorities/local/root.crt >"$tmp/ca.pem"
compose exec -T explorer sh -c "cat > /tmp/ca.pem" <"$tmp/ca.pem"
compose exec -T -e NODE_EXTRA_CA_CERTS=/tmp/ca.pem explorer node --input-type=module <evals/qualification/launch.mjs
