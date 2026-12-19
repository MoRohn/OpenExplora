#!/bin/bash
# Build once on a clean main checkout. Output is never a mutable checkout.
set -euo pipefail
out=${1:?New output directory}
test -z "$(git status --porcelain --untracked-files=normal)"
sha=$(git rev-parse HEAD)
export OE_RELEASE_IMAGE="openexplora:site-$sha"
mkdir "$out"
node tools/public-rights.mjs
docker build --platform linux/amd64 -t "$OE_RELEASE_IMAGE" -f deploy/Public.Dockerfile .
docker image inspect "$OE_RELEASE_IMAGE" --format '{{.Id}} {{.Os}}/{{.Architecture}}' >"$out/IMAGE.txt"
docker image save "$OE_RELEASE_IMAGE" | gzip -1 >"$out/site.tar.gz"
cp deploy/{compose.launch.yaml,compose.downloads.yaml,compose.assets.yaml,openexplora.caddy} "$out/"
cp ops/{activate.sh,verify.mjs,archive.mjs,compatibility.py,monitor.mjs,smoke.mjs} "$out/"
# Derive the revision in the exact image that will be promoted.
docker run --rm --network none --platform linux/amd64 --read-only --tmpfs /tmp:rw,size=32m -e OE_DATA=/tmp "$OE_RELEASE_IMAGE" node --input-type=module -e '
 import {spawn} from "node:child_process"
 import {once} from "node:events"
 const child=spawn(process.execPath,["server.mjs","--public"],{stdio:["ignore","pipe","inherit"]})
 try{
  await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("Boot failed")})])
  const r=await(await fetch(process.env.OE_ORIGIN+"/healthz")).json()
  if(!/^[0-9a-f]{64}$/.test(r.revision))throw Error("Invalid revision")
  console.log(r.revision)
 }finally{child.kill()}
' >"$out/REVISION"
node ops/manifest.mjs "$out"
(cd "$out";sha256sum * > SHA256SUMS;sha256sum -c SHA256SUMS)
