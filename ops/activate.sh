#!/bin/bash
# Run only inside an attested release directory on the operator's Linux host.
# Explicit old and new commit IDs are mandatory. No mutable branch resolution.
set -Eeuo pipefail
umask 077
base=/opt/openexplora
expected=${1:?Expected active commit or empty}
target=${2:?New immutable commit}
[[ $target =~ ^[0-9a-f]{40}$ && ( $expected == empty || $expected =~ ^[0-9a-f]{40}$ ) ]]
cd "$base/releases/$target"
exec 9>"$base/activation.lock"
flock -n 9
actual=empty
if test -L "$base/current"; then actual=$(basename "$(readlink -f "$base/current")"); fi
test "$actual" = "$expected"
test "$actual" != "$target"
sha256sum -c SHA256SUMS
test "$(cat ATTESTED)" = "$target"
test -s "$base/.env"
python3 -B compatibility.py "$target" "$actual"
test "$(df --output=avail -B1 / | tail -1)" -gt 1500000000
test "$(awk '/MemAvailable/{print $2}' /proc/meminfo)" -gt 150000
# This file is written by the operator, never by a visitor or the site image.
envfile="$base/.env"
if test -s "$base/$target.env"; then
  test -n "$actual" && test "$actual" != empty
  envfile="$base/$target.env"
fi
loadenv(){ set -a; source "$1"; set +a; }
loadenv "$envfile"
mountpoint -q "$OE_VOLUME"
test "$(findmnt -n -o TARGET -T "$OE_DOWNLOAD_DIR")" = "$OE_VOLUME"
test "$(findmnt -n -o SOURCE -M "$OE_VOLUME")" = "$(readlink -f "$OE_DEVICE")"
python3 - <<'PY'
import json,os,pathlib
p=json.load(open('manifest.json'))['mac']['editions']
for key in ('Lite','Standard'):
 assert p[key]['sha256']==os.environ['OE_'+key.upper()+'_SHA256'] and p[key]['accepted']
 path=pathlib.Path(os.environ['OE_DOWNLOAD_DIR'],'OpenExplora-'+key+'-arm64.zip')
 assert not path.is_symlink() and path.stat().st_size==p[key]['bytes']
 assert pathlib.Path(str(path)+'.sha256').read_text()==p[key]['sha256']+'  '+path.name+'\n'
PY
(cd "$OE_DOWNLOAD_DIR";sha256sum -c OpenExplora-Standard-arm64.zip.sha256 OpenExplora-Lite-arm64.zip.sha256)
export OE_RELEASE_IMAGE="openexplora:site-$target"
docker load -i site.tar.gz
test "$(docker image inspect "$OE_RELEASE_IMAGE" --format '{{.Id}} {{.Os}}/{{.Architecture}}')" = "$(cat IMAGE.txt)"
install -d -m 755 "$base/assets"
asset="$base/assets/$(cat REVISION)"
if ! test -d "$asset"; then
  container=$(docker create --network none "$OE_RELEASE_IMAGE")
  docker cp "$container:/srv/studio/web" "$asset.next-$$"
  docker rm -v "$container" >/dev/null
  chmod -R a+rX,go-w "$asset.next-$$"
  mv -T "$asset.next-$$" "$asset"
fi
compose(){ docker compose --env-file "$envfile" -p openexplora -f compose.launch.yaml -f compose.downloads.yaml -f compose.assets.yaml "$@"; }
compose config --quiet
switch_link(){ ln -s "releases/$1" "$base/new-$$"; mv -Tf "$base/new-$$" "$base/current"; }
journal(){ printf '%s %s %s %s\n' "$(date -u +%FT%TZ)" "$actual" "$target" "$1" >>"$base/history"; }
ready(){
 compose exec -T -e EXPECTED_REVISION="$(cat REVISION)" explorer node --input-type=module -e '
  import {setTimeout as wait} from "node:timers/promises"
  for(let i=0;i<40;i++){
    const r=await fetch("http://127.0.0.1:4332/readyz",{signal:AbortSignal.timeout(3000)})
    const d=await r.json()
    if(d.revision!==process.env.EXPECTED_REVISION||d.canaryFailures>=2)process.exit(1)
    if(r.ok&&d.state==="healthy"&&d.monitored&&d.canaryAgeMs!=null&&d.canaryAgeMs<180000&&!d.canaryFailures)process.exit(0)
    await wait(3000)
  }
  process.exit(1)'
}
journal starting
# Never replace the data volume to roll back an image.
rollback(){
 trap - ERR HUP INT TERM
 journal failed
 if test "$actual" != empty; then
  # The first schema switch is forward-only. Never start an expiry worker
  # against a migrated volume, even during automatic recovery.
  if test -n "${migrating:-}"; then
    journal needs-forward-recovery
    exit 1
  fi
  cd "$base/releases/$actual"
  envfile="$base/.env"
  loadenv "$envfile"
  export OE_RELEASE_IMAGE="openexplora:site-$actual"
  compose up -d --wait --wait-timeout 90
  compose kill -s SIGHUP explorer
  ready
  switch_link "$actual"
  journal recovered
 else
  compose stop -t 30
 fi
 exit 1
}
if test "$actual" != empty; then
 test -s "$base/backup-ok"
 test "$(( $(date +%s)-$(stat -c %Y "$base/backup-ok") ))" -lt 3600
 trap rollback ERR HUP INT TERM
 compose kill -s SIGUSR2 explorer
 compose exec -T explorer node -e 'const {DatabaseSync}=require("node:sqlite"),d=new DatabaseSync(process.env.OE_DATA+"/public/archive.sqlite",{readOnly:true});let n=0;const timer=setInterval(()=>{if(!d.prepare("SELECT count(*) n FROM attempts WHERE outcome=?").get("active").n)clearInterval(timer);else if(++n>=100)process.exit(1)},250)'
 if python3 -c 'import json,sys;sys.exit(json.load(open(sys.argv[1]))["schema"] >= 3)' "$base/releases/$actual/manifest.json"; then
  # Check prior publication permissions before changing retention. Abort if a publication arrived.
  compose exec -T explorer node -e 'const {DatabaseSync}=require("node:sqlite"),d=new DatabaseSync(process.env.OE_DATA+"/public/archive.sqlite",{readOnly:true});if(d.prepare("SELECT count(*) n FROM runs").get().n)throw Error("Review legacy publication permissions before migration")'
  migrating=1
 fi
fi
trap rollback ERR HUP INT TERM
compose up -d --wait --wait-timeout 90
compose exec -T -e EXPECTED_REVISION="$(cat REVISION)" explorer node --input-type=module <verify.mjs
ready
switch_link "$target"
journal active
if test "$envfile" != "$base/.env"; then
  cp "$base/.env" "$base/$actual.env.backup"
  mv -T "$envfile" "$base/.env"
fi
trap - ERR HUP INT TERM
