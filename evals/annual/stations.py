"""Sample the four daily clock slots without filling gaps. See docs/FORECASTS.md."""
import csv
from datetime import datetime, timedelta
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as outer:
    raw = outer.read("PRSA2017_Data_20130301-20170228.zip")
stations = {}
with zipfile.ZipFile(io.BytesIO(raw)) as archive:
    for name in sorted(archive.namelist()):
        if not name.endswith(".csv"):
            continue
        channels = {k: [] for k in "PM2.5 PM10 SO2 NO2 CO O3 TEMP PRES DEWP RAIN WSPM".split()}
        for i, row in enumerate(csv.DictReader(io.TextIOWrapper(archive.open(name)))):
            date = datetime(*(int(row[k]) for k in ("year","month","day","hour")))
            assert date == datetime(2013, 3, 1) + timedelta(hours=i)
            if i % 6:
                continue
            for k in channels:
                channels[k].append(None if row[k] == "NA" else float(row[k]))
        assert i == 35063
        stations[row["station"]] = channels
assert len(stations) == 12
content = json.dumps(stations, sort_keys=True, allow_nan=False, separators=(",", ":")).encode()
print(hashlib.sha256(content).hexdigest())
file = Path(__file__).with_name("stations.json.gz")
if "--snapshot" in sys.argv:
    file.write_bytes(gzip.compress(content,mtime=0))
else:
    assert gzip.decompress(file.read_bytes()) == content
