#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -sm) == 'Darwin arm64' ]]
npm run kernel
mkdir -p dist .work
output="${OE_APP_DIR:-dist}"
mkdir -p "$output"
app="$output/OpenExplora.app"
tmp=$(mktemp -d "$output/.stage.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
fetch() {
 if ! test -f "$1"; then curl --proto '=https' --fail --location --retry 2 -o "$1" "$2"; fi
 echo "$3  $1" | shasum -a 256 -c -
}
fetch .work/node.tgz https://nodejs.org/dist/v24.24.0/node-v24.24.0-darwin-arm64.tar.gz a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
fetch .work/llama.tgz https://github.com/ggml-org/llama.cpp/releases/download/b13468/llama-b13468-bin-macos-arm64.tar.gz 933d0ac3a2725b55c5a672f616f2169a35ef071d559323f1de818e7eaeb99b3e
mkdir -p "$tmp/Contents/MacOS" "$tmp/Contents/Resources/.work"
dest="$tmp/Contents/Resources"
tar xzf .work/node.tgz -C "$tmp" --strip-components=1 node-v24.24.0-darwin-arm64/{bin/node,LICENSE}
mv "$tmp/bin/node" "$dest/node"
mv "$tmp/LICENSE" "$dest/node-LICENSE"
rmdir "$tmp/bin"
mkdir "$dest/llama"
tar xzf .work/llama.tgz -C "$dest/llama" --strip-components=1 'llama-b13468/llama-server' 'llama-b13468/LICENSE' 'llama-b13468/*.dylib'
find "$dest/llama" -type f -name '*-impl.dylib' ! -name libllama-server-impl.dylib -delete
cp .work/oe-kernel "$dest/.work/"
/usr/bin/strip -S "$dest/.work/oe-kernel"
cp -R web engine learning server.mjs LICENSE NOTICE "$dest/"
mkdir -p "$dest/evals/annual"
cp evals/annual/{external.json,external.json.gz,protocol.json} "$dest/evals/annual/"
rm -rf "$dest/learning/__pycache__"
# Fail before replacing an app if an optional download or private archive leaked in.
for item in LICENSE NOTICE node-LICENSE learning/bases.json learning/requirements.lock web/vendor/{dm-sans,fflate,lucide,manrope,pdfjs-dist,space-grotesk}-LICENSE.txt; do
  test -s "$dest/$item"
done
if find "$dest" \( -name '*.pte' -o -name '*.ptn' -o -name '*.gguf' -o -name '*.whl' -o -name '*.sqlite*' -o -name pos_embed.bin -o -name muse_inference -o -name tokenizer.json -o -name chat_template.jinja -o -name private -o -name env \) -print -quit | grep -q .; then
  echo 'Refusing to package a local runtime, model download or archive.' >&2
  exit 1
fi
cp mac/Info.plist "$tmp/Contents/"
swiftc -O mac/Launcher.swift -o "$tmp/Contents/MacOS/OpenExplora"
swiftc -O mac/Vision.swift -o "$dest/vision"
mkdir -p .work/Orbit.iconset
sed 's/viewBox="0 0 128 128" role="img">/viewBox="0 0 80 80"><rect x="2" y="2" width="76" height="76" rx="17" fill="#faf9f3"\/><g transform="translate(8 8) scale(.5)">/;s@</svg>@</g></svg>@' web/brand/orbit.svg >.work/tile.svg
for n in 16 32 128 256 512; do
 rsvg-convert -w "$n" .work/tile.svg -o ".work/Orbit.iconset/icon_${n}x${n}.png"
 rsvg-convert -w "$((n*2))" .work/tile.svg -o ".work/Orbit.iconset/icon_${n}x${n}@2x.png"
done
iconutil -c icns .work/Orbit.iconset -o "$dest/Orbit.icns"
if [ -d "$app" ]; then
 test "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" = com.openexplora.local
 mv "$app" "$tmp.previous"
fi
mv "$tmp" "$app"
for exe in "$app/Contents/Resources/"{node,vision,.work/oe-kernel,llama/llama-server} "$app/Contents/Resources/llama/"*.dylib;do
 test ! -L "$exe" || continue
 codesign --force --sign - "$exe"
 codesign --verify --strict "$exe"
done
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
"$app/Contents/Resources/node" --version
if [ -d "$tmp.previous" ];then rm -rf "$tmp.previous";fi
ditto -c -k --norsrc --noextattr --noacl --keepParent "$app" dist/OpenExplora-arm64.zip
