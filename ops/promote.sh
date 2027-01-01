#!/bin/bash
# The operator must pin the expected old version and the attested, successful run.
set -euo pipefail
umask 077
action=$1
run=$2
old=$3
repo=MoRohn/OpenExplora
[[ $action == promote || $action == rollback ]]
[[ $run =~ ^[0-9]+$ && ( $old == empty || $old =~ ^[0-9a-f]{40}$ ) ]]
sha=$(gh api "repos/$repo/actions/runs/$run" --jq 'select(.head_branch=="main" and .event=="push" and .path==".github/workflows/checks.yml" and .conclusion=="success")|.head_sha')
[[ $sha =~ ^[0-9a-f]{40}$ ]]
if test "$action" = promote; then test "$sha" = "$(gh api "repos/$repo/commits/main" --jq .sha)"; fi
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cd "$dir"
gh run download "$run" -R "$repo" -n "site-$sha"
gh attestation verify site-bundle.tar --repo "$repo" --signer-workflow "$repo/.github/workflows/checks.yml" --source-ref refs/heads/main --source-digest "$sha"
tar -xf site-bundle.tar ./manifest.json
test "$(node -p "require('./manifest.json').commit")" = "$sha"
test "$(node -p "require('./manifest.json').schema")" = 3
test "$(node -p "require('./manifest.json').policy.retention")" = inactive-90d
if test -n "${OE_VERIFIED_MANIFEST:-}";then
  [[ $OE_VERIFIED_MANIFEST == /* ]]
  cp manifest.json "$OE_VERIFIED_MANIFEST"
fi
digest=$(shasum -a 256 site-bundle.tar|cut -d' ' -f1)
if test "${OE_VERIFY_ONLY:-0}" = 1; then echo "$sha $digest";exit 0;fi
: "${OE_TARGET:?Set authorized user@host}"
[[ $OE_TARGET =~ ^[a-zA-Z0-9_]+@[a-zA-Z0-9.-]+$ ]]
# Use a pre-pinned SSH host key. Only the release directory crosses the network.
ssh -o StrictHostKeyChecking=yes -o BatchMode=yes "$OE_TARGET" "set -eu;umask 077
mkdir -p /opt/openexplora/releases/$sha
cd /opt/openexplora/releases/$sha
cat >bundle-$run
echo '$digest  bundle-$run' | sha256sum -c -
if ! test -f ATTESTED; then
  tar --no-same-owner -xf bundle-$run
  sha256sum -c SHA256SUMS
  echo '$sha' > ATTESTED
  echo '$digest' > BUNDLE_DIGEST
else
  test '$digest' = \"\$(cat BUNDLE_DIGEST)\"
fi
rm bundle-$run
bash activate.sh $old $sha" <site-bundle.tar
