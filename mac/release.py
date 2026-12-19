"""Developer ID release steps. Input must be a trusted, freshly staged edition."""

import argparse
import hashlib
import os
from pathlib import Path
import plistlib
import re
import subprocess
import tempfile
import zipfile


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def call(*cmd):
    subprocess.run(cmd, check=True)


def inspect(path, team):
    info = subprocess.check_output(
        ["codesign", "-dvvv", path], stderr=subprocess.STDOUT, text=True
    )
    for token in [
        "Authority=Developer ID Application:",
        "TeamIdentifier=" + team + "\n",
        "Timestamp=",
        "(runtime)",
    ]:
        require(token in info, f"{path} missing {token}")
    call("codesign", "--verify", "--strict", path)


def binaries(app):
    magic = {
        bytes.fromhex(v)
        for v in (
            "cffaedfe",
            "feedfacf",
            "cefaedfe",
            "feedface",
            "cafebabe",
            "bebafeca",
            "cafebabf",
            "bfbafeca",
        )
    }
    for path in sorted((app / "Contents/Resources").rglob("*")):
        if path.is_symlink():
            require(
                not os.path.isabs(os.readlink(path))
                and path.resolve(strict=True).is_relative_to(app),
                f"Unsafe link {path}",
            )
        elif path.is_file():
            with path.open("rb") as f:
                if f.read(4) in magic:
                    yield path


def sign(app, identity, team, files):
    require(
        re.fullmatch("[0-9A-Fa-f]{40}", identity or ""),
        "Specify the Developer ID SHA-1 identity",
    )
    call("codesign", "--verify", "--deep", "--strict", app)
    # Shareable installations need read access for other accounts, but no group write access.
    call("chmod", "-R", "a+rX,go-w", app)
    with tempfile.TemporaryDirectory() as tmp:
        entitlements = Path(tmp) / "node.plist"
        entitlements.write_bytes(
            plistlib.dumps({"com.apple.security.cs.allow-jit": True})
        )
        for path in [*files, app]:
            extra = (
                ["--entitlements", entitlements]
                if path == app / "Contents/Resources/node"
                else []
            )
            call(
                "codesign",
                "--force",
                "--options",
                "runtime",
                "--timestamp",
                "--sign",
                identity,
                *extra,
                path,
            )
            if path != app:
                inspect(path, team)
    inspect(app, team)


def archive(app, dest):
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / (app.stem.replace(" ", "-") + "-arm64.zip")
    require(
        not target.exists() and not target.with_suffix(".zip.sha256").exists(),
        "Use an empty output",
    )
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        path = Path(tmp) / target.name
        with zipfile.ZipFile(path, "x", allowZip64=True) as z:
            for file in sorted(app.rglob("*")):
                key = str(file.relative_to(app.parent))
                if file.is_symlink():
                    item = zipfile.ZipInfo(key)
                    item.create_system = 3
                    item.external_attr = 0o120777 << 16
                    z.writestr(item, os.readlink(file))
                elif file.is_file():
                    method = (
                        zipfile.ZIP_STORED
                        if file.stat().st_size > 100000000
                        else zipfile.ZIP_DEFLATED
                    )
                    z.write(file, key, compress_type=method, compresslevel=1)
        h = hashlib.sha256()
        with path.open("rb") as f:
            for block in iter(lambda: f.read(8388608), b""):
                h.update(block)
        path.rename(target)
        target.with_suffix(".zip.sha256").write_text(
            h.hexdigest() + "  " + target.name + "\n"
        )
        print(target, target.stat().st_size, h.hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["sign", "check", "staple"])
    parser.add_argument("app", type=Path)
    parser.add_argument("--identity")
    parser.add_argument("--team", required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    app = args.app.resolve(strict=True)
    require(
        app.name in ["OpenExplora Standard.app", "OpenExplora Lite.app"],
        "Unexpected bundle name",
    )
    edition = app.stem.split()[-1].lower()
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(
        info["CFBundleIdentifier"] == "com.openexplora.local"
        and info["CFBundleName"] == app.stem
        and (app / "Contents/Resources/edition.txt").read_text() == edition,
        "Unexpected application",
    )
    require(re.fullmatch("[A-Z0-9]{10}", args.team), "Expected Apple team ID")
    files = list(binaries(app))
    require(app / "Contents/Resources/node" in files, "No embedded Node executable")
    if args.action != "check":
        require(
            args.output and not args.output.resolve().is_relative_to(app),
            "Separate ZIP directory required",
        )
    if args.action == "sign":
        sign(app, args.identity, args.team, files)
    else:
        for file in files:
            inspect(file, args.team)
        inspect(app, args.team)
    if args.action == "staple":
        call("xcrun", "stapler", "staple", app)
        call("xcrun", "stapler", "validate", app)
        call("spctl", "--assess", "--type", "execute", "--verbose=4", app)
    call("codesign", "--verify", "--deep", "--strict", app)
    print(f"Verified {len(files)} nested binaries and {app.name}", flush=True)
    if args.action != "check":
        archive(app, args.output)


if __name__ == "__main__":
    main()
