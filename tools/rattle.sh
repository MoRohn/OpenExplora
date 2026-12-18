#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
pin=3237c1496bb7566637d2bacf51c67d8c984d4e56
[[ "$(uname -sm)" == "Linux x86_64" ]] && grep -q -w avx2 /proc/cpuinfo || { echo 'Rattle needs x86_64 Linux with AVX2' >&2; exit 1; }
mkdir -p .work
upstream="$root/.work/rattle-$pin"
if ! test -d "$upstream/.git"; then
 git clone --filter=blob:none https://github.com/anthropics/rattle.git "$upstream"
 git -C "$upstream" checkout --detach "$pin"
fi
test "$(git -C "$upstream" rev-parse HEAD)" = "$pin"
cd "$upstream/rattle"
if ! test -x build/rattle; then
 (cd ../antt && rustup target add x86_64-unknown-linux-musl)
 ./bootstrap.sh
fi
mkdir -p tests/openexplora/src
cp "$root"/rattle/{BUILD.bazel,expected.txt} tests/openexplora/
cp "$root"/rattle/src/main.rs tests/openexplora/src/
bazel test //tests/openexplora:search_test //tests/openexplora:evaluate_test
bazel build //tests/openexplora:search
cd "$root"
cp "$upstream/rattle/bazel-bin/tests/openexplora/search" .work/oe-rattle
OE_KERNEL="$root/.work/oe-rattle" node --test tests/kernel.test.mjs
