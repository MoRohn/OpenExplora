"""Install pinned local models. No uploader, executable repository code or cloud token."""

from pathlib import Path
import subprocess, sys, json, os, hashlib, shutil, platform

os.umask(0o077)
here = Path(__file__).resolve().parent
home = Path(sys.argv[1]).resolve()
if platform.machine() != "arm64" or sys.platform != "darwin":
    raise SystemExit("Use an Apple silicon Mac.")
home.mkdir(exist_ok=True, parents=True)
uv = shutil.which("uv") or "/opt/homebrew/bin/uv"
if not Path(uv).exists():
    raise SystemExit("Install uv to manage Python 3.12.")
if tuple(map(int, platform.mac_ver()[0].split(".")[:2])) < (26, 2):
    raise SystemExit("Requires macOS 26.2+")
if int(subprocess.check_output(["/usr/sbin/sysctl", "-n", "hw.memsize"])) < 24 * 1024**3:
    raise SystemExit("Use at least 24 GiB of unified memory.")
if not (home / "env/bin/python").exists():
    subprocess.run(
        [uv, "venv", home / "env", "--python", "3.12.16", "--managed-python"],
        check=True,
    )
subprocess.run(
    [
        uv,
        "pip",
        "install",
        "--python",
        home / "env/bin/python",
        "--require-hashes",
        "--only-binary",
        ":all:",
        "-r",
        here / "requirements.lock",
    ],
    check=True,
)


def digest(f):
    h = hashlib.sha256()
    with f.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1048576), b""):
            h.update(chunk)
    return h.hexdigest()


entry = json.loads((here / "bases.json").read_text())
target = home / entry["revision"]
target.mkdir(exist_ok=True)
# Only a complete, verified transfer may advertise readiness.
(home / "ready").unlink(missing_ok=True)
for file, expected in entry["files"].items():
    dest = target / file
    if dest.is_file() and digest(dest) == expected:
        continue
    tmp = target / (file + ".part")
    size = entry["size"] if file == entry["file"] else 6291456
    if not tmp.exists() or tmp.stat().st_size < size:
        used = tmp.stat().st_size if tmp.exists() else 0
        if shutil.disk_usage(home).free < size - used + 3_000_000_000:
            raise SystemExit("Free more disk space.")
        url = (
            "https://huggingface.co/"
            + entry["repo"]
            + "/resolve/"
            + entry["revision"]
            + "/"
            + entry["variant"]
            + "/"
            + file
        )
        subprocess.run(
            [
                "/usr/bin/curl",
                "-q",
                "-fsSL",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--retry",
                "3",
                "-C",
                "-",
                "-o",
                tmp,
                url,
            ],
            check=True,
        )
    if digest(tmp) != expected:
        tmp.unlink()
        raise ValueError("Base digest mismatch for " + file)
    tmp.replace(dest)
(home / "ready").write_text(entry["sha256"])
