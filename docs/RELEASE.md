# Releasing OpenExplora

The Mac apps and public site have independent release decisions. Keep study profiles, raw test results, signing material and unpublished builds outside the checkout.

## Mac apps

1. Start from a reviewed snapshot and a clean build directory. Follow the model preparation in [Product](PRODUCT.md). Run each edition command with `--app-only` in a separate staging directory. Keep a pristine copy for recovery. Check model redistribution terms and notices before any public release.
2. Select the Developer ID Application identity from `security find-identity -v -p codesigning`. Use the team's ten-character ID and the certificate fingerprint. Sign a fresh copy of each staged app. The release tool timestamps and verifies the nested executables before sealing the outer app. Only the embedded Node runtime receives the JIT entitlement.
3. Use a Keychain profile validated for that team. Apple documents [app-specific passwords](https://support.apple.com/en-us/102654) and [notarytool](https://developer.apple.com/documentation/technotes/tn3147-migrating-to-the-latest-notarization-tool). Enter the password only at the interactive prompt. Keep both the upload and distribution directories private.

```sh
# Set APP to one full app path. Repeat signing for each edition.
python3 mac/release.py sign "$APP" --identity "$IDENTITY" --team "$TEAM" --output "$UPLOADS"
# Once both are signed, run the extracted archives offline under an isolated profile.
node evals/product/readers.mjs "$UPLOADS" "$TEST_RESULTS"
# One-time interactive setup if the profile does not exist.
xcrun notarytool store-credentials OpenExplora --team-id "$TEAM" --apple-id "$ACCOUNT"
```

For each approved upload, check the matching ZIP checksum and save its Apple submission ID. Never upload the profile, a development ZIP or the whole release folder. If interrupted, check history and resume with the existing ID. Review the log and match the submitted archive digest before stapling.

```sh
(cd "$UPLOADS" && shasum -a 256 -c "$ZIP.sha256")
xcrun notarytool submit "$UPLOADS/$ZIP" -p OpenExplora --output-format json
xcrun notarytool wait "$ID" -p OpenExplora
xcrun notarytool log "$ID" -p OpenExplora "$TEST_RESULTS/$ID.json"
```

Only after **Accepted**, staple the matching app and package it in a new directory. This changes the download hash. Recheck the final extracted copy, using a fresh directory per test.

```sh
python3 mac/release.py staple "$APP" --team "$TEAM" --output "$FINAL"
(cd "$FINAL" && shasum -a 256 -c "$ZIP.sha256")
ditto -x -k "$FINAL/$ZIP" "$EXTRACT"
python3 mac/release.py check "$EXTRACT/$(basename "$APP")" --team "$TEAM"
xcrun stapler validate "$EXTRACT/$(basename "$APP")"
spctl --assess --type execute --verbose=4 "$EXTRACT/$(basename "$APP")"
```

Run the offline checks again on both final ZIPs. Test a normal quarantined download in a clean account with Gatekeeper enabled, including launch, Library recovery, edition switching and a local Exploration. Keep the final hashes with the final ZIPs. If any check fails, withhold the download.

## Website rehearsal

Use a local Docker daemon with Compose supporting health check start intervals. The test creates its own internal network and local certificate authority. It never alters host trust, registers DNS or publishes ports. The production site blocks are validated separately.

```sh
export OE_RELEASE_IMAGE=openexplora:0.1.0-6
npm run audit:public
docker build --platform linux/amd64 -t "$OE_RELEASE_IMAGE" -f deploy/Public.Dockerfile .
node evals/qualification/linux.mjs "$EVIDENCE/linux.json" --launch
bash evals/qualification/launch.sh > "$EVIDENCE/tls.json"
```

The launch test uses a loaded image, one CPU, 384 MiB of memory and no container swap. The default Linux test still builds its own image and uses 1 GiB. Record the image ID, archive checksum and revision. The web service runs the public demo only. Keep Mac downloads unset until separately cleared and hosted on storage supporting large files, checksums and byte ranges.

## Cutover after approval

- Recheck host headroom, running sites, proxy version, port ownership, Docker compatibility, firewall, DNS and certificate authority records. Save the previous configuration and DNS values. Agree on an operator for reports and backup recovery. Hold if the shared host lacks capacity.
- Verify the launch kit checksums and loaded image ID. Inspect `docker compose -p openexplora -f compose.launch.yaml config` with the exact image tag. Stage the worker privately and check health. Keep the dedicated public data volume and an independently restorable backup. Never attach a personal Library.
- In the existing proxy's own configuration, retain its current networks and add the external network `openexplora_private` to the proxy only. Validate the merged Caddyfile with the included site blocks. Check reachability from the proxy. Preserve other sites and test them after reload. Do not expose port 4332.
- Point only the apex and explicit www records at the approved ingress, preserving unrelated records. Check for conflicting aliases and stale IPv6 answers. Verify public DNS, automatic TLS, www redirects, health, Covenant, Demo, export and the report queue. Use a designated synthetic record only with publication approval. Monitor resource pressure, retries, response times and disk use.
- On failure, stop new submissions, preserve the public archive and export any pending reports. Restore prior DNS values, proxy configuration and network membership, accounting for cached DNS. Restore the last compatible image and archive where applicable. Validate existing sites and do not delete the data volume.

## Combined website and Mac downloads

Use the combined release only once both final ZIPs and matching hash files have passed the Mac checks. Run `bash evals/qualification/launch.sh --downloads` with the web image set to test the HTTP path using disposable byte fixtures. The checks require both digests, exercise byte ranges and confirm an interrupted transfer cannot combine two releases.

Stage the four files in a new restricted release directory, verify the uploaded bytes independently against the Mac digests and preserve the current release for rollback. Confirm the expected storage device is mounted. Give the worker read access only to the selected release directory. Never mount a whole volume, a home directory or Keychain data. Record the absolute directory in `OE_DOWNLOAD_DIR` and the two verified SHA-256 values in `OE_STANDARD_SHA256` and `OE_LITE_SHA256`. The overlay checks the hash files at startup. The operator must verify the actual bytes before enabling it.

```sh
docker compose -p openexplora -f compose.launch.yaml -f compose.downloads.yaml config
```

With the worker still private, check both complete downloads against the trusted digests, verify the health revision, then enable the proxy and DNS. The download paths include the archive digest. Verify HTTPS, content length, the ETag and a resumed range from each public URL. To withdraw downloads while keeping the web demo online, recreate the worker with just the base Compose file, confirm the empty editions list and test that the former URLs return 404. Preserve the public archive.
