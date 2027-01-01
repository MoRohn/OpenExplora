"""Validate an attested site pair before any container or archive change."""
import json
from pathlib import Path
import re
import sys


def check(current, expected, revision, previous=None):
    def require(condition):
        if not condition:
            raise ValueError("Incompatible site, configuration, schema or Mac release")

    require(current["commit"] == expected and current["format"] == "openexplora-site/1")
    require(current["schema"] == 3 and current["config"] == 1 and current["policy"]["retention"] == "inactive-90d" and current["revision"] == revision)
    require(re.fullmatch("[a-f0-9]{64}", revision))
    pair = current["mac"]
    require(pair["format"] == "openexplora-mac/1" and pair["version"] == current["version"])
    require(pair["editions"].keys() == {"Standard", "Lite"})
    for item in pair["editions"].values():
        require(item["accepted"] is True and item["bytes"] > 0)
        require(re.fullmatch("[0-9a-f]{64}", item["sha256"]))
    if previous is not None:
        require(previous["schema"] in current["reads"])
        require(previous["schema"] in [1, 2] or current["schema"] in previous["reads"])
        require(previous["config"] == current["config"])
        require(previous["records"] == current["records"])
        old = previous["mac"]
        if old != pair:
            require(current.get("previousMac") == old)
            require(pair["platform"] == old["platform"] and pair["version"] == old["version"])
            require(pair["build"] == old["build"] + 1)
            require(re.fullmatch("[0-9a-f]{40}", pair["commit"]) and pair["commit"] != old["commit"])
            for name, item in pair["editions"].items():
                require(item["sha256"] != old["editions"][name]["sha256"])
                require(item["url"] == f"https://openexplora.com/downloads/{item['sha256']}/OpenExplora-{name}-arm64.zip")


if __name__ == "__main__":
    target, active = sys.argv[1:]
    old = None if active == "empty" else json.loads(Path("..", active, "manifest.json").read_text())
    check(json.loads(Path("manifest.json").read_text()), target, Path("REVISION").read_text().strip(), old)
