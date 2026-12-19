"""Read only pinned public archives. No gap filling, smoothing or rescaling."""
import csv
from datetime import datetime
import gzip
import hashlib
import io
import json
from pathlib import Path
import sys
import zipfile

folder = Path(sys.argv[1])
sources = json.loads(Path(__file__).with_name('sources.json').read_text())
result = {}

def observe(name, member, fields):
    path = folder / (name+'.zip')
    if hashlib.sha256(path.read_bytes()).hexdigest() != sources[name][1]:
        raise ValueError(name)
    with zipfile.ZipFile(path) as z, z.open(member) as f:
        stream = gzip.GzipFile(fileobj=f) if member.endswith('.gz') else f
        reader = csv.reader(io.TextIOWrapper(stream,encoding='latin1'),
                            delimiter=';' if name in ('235','360') else ',')
        header = next(reader)
        by_time = {}
        for r in reader:
            if not r or not r[0]:
                continue
            if name in ('235','360'):
                if r[1].replace('.',':') not in ('00:00:00','06:00:00','12:00:00','18:00:00'):
                    continue
                t = datetime.strptime(r[0],'%d/%m/%Y').replace(hour=int(r[1][:2]))
            elif name=='bikes':
                t = datetime.fromisoformat(r[1]).replace(hour=int(r[5]))
            elif name=='seoul':
                t = datetime.strptime(r[0],'%d/%m/%Y').replace(hour=int(r[2]))
            else:
                t = datetime.fromisoformat(r[7 if name=='492' else 0])
            if t.hour%6 or t.minute or t.second:
                continue
            key = t.toordinal()*4+t.hour//6
            values = {}
            for i in fields:
                val=r[i].strip().replace(',','.')
                values[header[i]] = None if val in ('','?') or float(val)==-200 else float(val)
            if key in by_time:
                for k,v in values.items():
                    if by_time[key][k]!=v:
                        values[k]=None
            by_time[key]=values
    result[name]={key:[by_time.get(t,{}).get(key) for t in range(min(by_time),max(by_time)+1)]
                  for key in values}

observe('235','household_power_consumption.txt',[2])
observe('360','AirQualityUCI.csv',[2,7,9,12,13,14])
observe('374','energydata_complete.csv',[1])
observe('492','Metro_Interstate_Traffic_Volume.csv.gz',[8])
observe('bikes','hour.csv',[-1])
observe('seoul','SeoulBikeData.csv',[1])
(folder/'series.json').write_text(json.dumps(result,allow_nan=False))
