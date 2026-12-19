import csv
from datetime import datetime, timedelta
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

folder = Path(sys.argv[1])
data = {}
def check(name, expected):
    path = folder/name
    if hashlib.sha256(path.read_bytes()).hexdigest()!=expected:
        raise ValueError(name)
    return path

with check('power.csv','6a7f2bc571314cbf9c321cc03437691cd4be95c3a6f075e60ff99e8035c704c8').open() as f:
    reader = csv.DictReader(f)
    names = ['AT','BE','CZ','DK','ES','FR','DE','IT','NL','PT']
    fields = ['load_actual_entsoe_transparency','solar_generation_actual','wind_onshore_generation_actual']
    prior = None
    for row in reader:
        t = datetime.fromisoformat(row['utc_timestamp'].replace('Z','+00:00'))
        if t.hour%6:
            continue
        if prior and prior+timedelta(hours=6)!=t:
            raise ValueError(t)
        prior = t
        for code in names:
            for field in fields:
                val = row.get(code+'_'+field)
                data.setdefault(code+'_'+field.split('_')[0],[]).append(float(val) if val else None)
with zipfile.ZipFile(check('849.zip','3c4bf684161180937043a9fb65701a83d44b740b0d42f0492b6e7aec57ddbbfe')) as z:
    reader = csv.reader(io.TextIOWrapper(z.open('Tetuan City power consumption.csv')))
    next(reader)
    prior = None
    for row in reader:
        t=datetime.strptime(row[0],'%m/%d/%Y %H:%M')
        if t.hour%6 or t.minute:
            continue
        if prior and prior+timedelta(hours=6)!=t:
            raise ValueError(t)
        prior = t
        for i in range(3):
            data.setdefault('MA'+str(i+1)+'_load',[]).append(float(row[6+i]))
(folder/'power.json').write_text(json.dumps(data,allow_nan=False))

extra = json.loads(Path(__file__).with_name('replication.json').read_text())['countries']
remaining = {n+'_load':[] for n in extra}
with (folder/'power.csv').open() as f:
    for row in csv.DictReader(f):
        if int(row['utc_timestamp'][11:13])%6:
            continue
        for n in extra:
            v = row[n+'_load_actual_entsoe_transparency']
            remaining[n+'_load'].append(float(v) if v else None)
(folder/'replication.json').write_text(json.dumps(remaining,allow_nan=False))
