#!/bin/bash
# Exercise the actual Linux switch on a disposable hosted runner. Synthetic Mac
# files and test manifests stay outside the signed bundle. No SSH or public ports.
set -euo pipefail
trap 'echo "Switch rehearsal failed at line $LINENO" >&2' ERR
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$RUNNER_OS" = Linux
test -n "$RUNNER_TEMP"
test -z "${DOCKER_HOST:-}"
test "$(docker context show)" = default
test ! -e /opt/openexplora
test -z "$(docker ps -aq --filter label=com.docker.compose.project=openexplora)"
test -z "$(docker volume ls -q --filter name=openexplora_public-only)"
test -z "$(docker network ls -q --filter name=openexplora_private)"
sourceDir="$RUNNER_TEMP/site"
sha="$GITHUB_SHA"
prior=$(printf '%040d' 1)
broken=$(printf '%040d' 2)
root=/opt/openexplora
# Keep the real script, including all mount and schema checks. Use an actual temporary filesystem.
sudo mkdir "$root"
sudo chown "$(id -u):$(id -g)" "$root"
mkdir "$root/releases" "$root/vol"
sudo mount -t tmpfs -o "size=8m,mode=0755,uid=$(id -u),gid=$(id -g)" "$root/fixture" "$root/vol"
cleanup(){
 docker compose -p openexplora -f "$sourceDir/compose.launch.yaml" down --volumes || true
 sudo umount "$root/vol"
}
trap cleanup EXIT
test -w "$root/vol"
mkdir -m 755 "$root/vol/pair"
printf 'OE_VOLUME=%s/vol\nOE_DEVICE=%s/fixture\nOE_DOWNLOAD_DIR=%s/vol/pair\n' "$root" "$root" "$root" >"$root/.env"
for edition in Lite Standard;do
 f=OpenExplora-$edition-arm64.zip
 (cd "$root/vol/pair"; dd if=/dev/zero of="$f" bs=4096 count=8;echo "$edition" >>"$f";sha256sum "$f" >"$f.sha256"
 chmod 644 "$f" "$f.sha256"
 echo "OE_${edition^^}_SHA256=$(cut -d' ' -f1 "$f.sha256")") >>"$root/.env"
done
for id in "$prior" "$sha" "$broken"; do
 dest="$root/releases/$id"
 cp -r "$sourceDir" "$dest"
 cd "$dest"
 if test "$id" != "$sha";then
  docker tag "$OE_RELEASE_IMAGE" "openexplora:site-$id"
  docker save "openexplora:site-$id"|gzip -1 >site.tar.gz
 fi
 python3 - "$id" <<'PY'
import json,sys,pathlib,hashlib
m=json.load(open("manifest.json"))
m['commit']=sys.argv[1]
for key in ['Lite','Standard']:
 b=pathlib.Path('/opt/openexplora/vol/pair/OpenExplora-'+key+'-arm64.zip').read_bytes()
 m['mac']['editions'][key]=dict(sha256=hashlib.sha256(b).hexdigest(),bytes=len(b),accepted=True)
json.dump(m,open('manifest.json','w'))
PY
 if test "$id" = "$broken";then echo 'throw Error("Synthetic smoke failure")' >>verify.mjs;fi
 rm SHA256SUMS
 sha256sum * >SHA256SUMS
 echo "$id" >ATTESTED
done
activate(){ bash -x "$root/releases/$2/activate.sh" "$1" "$2"; }
active(){ test "$(basename "$(readlink -f "$root/current")")" = "$1"; }
activate empty "$prior"
active "$prior"
echo rehearsal >"$root/backup-ok"
if activate empty "$sha";then exit 1;fi
activate "$prior" "$sha"
active "$sha"
if activate "$sha" "$broken";then exit 1;fi
active "$sha"
grep -q ' recovered$' "$root/history"
activate "$sha" "$prior"
active "$prior"
cat "$root/history"
