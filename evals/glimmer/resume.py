"""Run the actual installer with a tiny fixture, no network and a partial first transfer."""

import hashlib, json, runpy, shutil, subprocess, sys, tempfile, os
from pathlib import Path
from unittest.mock import patch

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve()
    installer = root / "install.py"
    shutil.copyfile("learning/install.py", installer)
    data = b"checked fixture"
    digest = hashlib.sha256(data).hexdigest()
    spec = dict(
        repo="synthetic",
        variant="test",
        revision="pin",
        file="model.pte",
        size=len(data),
        files={"model.pte": digest},
        sha256=digest,
    )
    (root / "bases.json").write_text(json.dumps(spec))
    home = root / "model"
    dest = home / "pin/model.pte"
    partial = dest.with_suffix(".pte.part")
    attempts = []

    def fake(args, check):
        if args[0] != "/usr/bin/curl":
            return
        assert args[-1] == "https://huggingface.co/synthetic/resolve/pin/test/model.pte"
        assert args[args.index("-C") + 1] == "-" and args[-2] == partial
        attempts.append(1)
        if len(attempts) == 1:
            partial.write_bytes(data[:5])
            raise subprocess.CalledProcessError(18, args)
        assert partial.read_bytes() == data[:5]
        with partial.open("ab") as f:
            f.write(data[5:])

    with patch.object(sys, "argv", [str(installer), str(home)]), patch(
        "shutil.which", return_value=sys.executable
    ), patch("subprocess.run", side_effect=fake), patch(
        "subprocess.check_output", return_value=b"51539607552"
    ), patch(
        "shutil.disk_usage", return_value=shutil._ntuple_diskusage(10**10, 0, 10**10)
    ), patch(
        "platform.mac_ver", return_value=("26.2",)
    ), patch(
        "platform.machine", return_value="arm64"
    ), patch.object(
        sys, "platform", "darwin"
    ):
        try:
            runpy.run_path(str(installer))
        except subprocess.CalledProcessError:
            pass
        assert not dest.exists() and not (home / "ready").exists()
        runpy.run_path(str(installer))
        assert (
            dest.read_bytes() == data
            and not partial.exists()
            and (home / "ready").read_text() == digest
        )
        dest.unlink()
        partial.write_bytes(b"x" * len(data))
        try:
            runpy.run_path(str(installer))
        except ValueError:
            pass
        assert not dest.exists() and not partial.exists() and not (home / "ready").exists()
print("Interrupted, resumed and rejected a damaged download using mocked transfers.")
