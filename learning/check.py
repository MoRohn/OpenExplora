"""Exercise both isolated private workers using synthetic test votes."""

from pathlib import Path
import json, subprocess, os, sys, tempfile
from fixtures import chart

root = Path(__file__).resolve().parent


def run(path, examples, interrupt=False, parent=None):
    env = {**os.environ, "OE_TEST_STOP_AFTER": "3" if interrupt else "0"}
    message = dict(records=examples, parent=parent)
    return json.loads(
        subprocess.check_output(
            [sys.executable, "-B", root / "private.py", path],
            input=json.dumps(message),
            text=True,
            env=env,
        )
    )


for role in ["plot", "measurement"]:
    rows = [
        dict(
            input=chart("pins", 7400 + i, i % 3)
            if role == "plot"
            else dict(values=[[5, 3], [4, 5], [6, 6]][i % 3]),
            target=i % 3,
            vote="A",
        )
        for i in range(6)
    ]
    with tempfile.TemporaryDirectory() as folder:
        clean = Path(folder) / ("a" * 64)
        recovery = Path(folder) / "recovery"
        expected = run(clean, rows)
        assert run(recovery, rows, True)["paused"]
        (recovery / "pause").unlink()
        resumed = run(recovery, rows)
        assert expected["weights"] == resumed["weights"]
        replay = run(Path(folder) / "second", rows, parent=clean.name)
        assert replay["controller"] != expected["controller"] and replay["probes"] == 2
        print(role, "recovery + replay passed")
