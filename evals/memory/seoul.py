"""Local transform. Identifiers are evaluator-assigned joins, never station facts."""
import csv,zipfile,io,sys,json,hashlib,statistics
from pathlib import Path
p=Path(sys.argv[1])
assert hashlib.sha256(p.read_bytes()).hexdigest()=='139e9908f0a3544bb222386855c9ce107e96467306bb8e4ce936aab59e7baac4'
with zipfile.ZipFile(p) as z:
    rows=list(csv.reader(io.TextIOWrapper(z.open('SeoulBikeData.csv'),encoding='latin1')))[1:]
dates=[]
for i in range(0,len(rows),24):
    chunk=rows[i:i+24]
    assert len(set(x[0] for x in chunk))==1 and [int(x[2]) for x in chunk]==list(range(24))
    dates.append((chunk[0][0],sum(int(x[1]) for x in chunk),all(x[-1]=='Yes' for x in chunk)))
# First adjacent seven-day windows with one closed date and a complete second period.
for i in range(len(dates)-14):
    a,b=dates[i:i+7],dates[i+7:i+14]
    if sum(not v and n==0 for d,n,v in a)==1 and all(v or n==0 for d,n,v in a) and all(v for d,n,v in b):break
else:raise ValueError('No complete matched windows')
idx=next(j for j,(_,_,v) in enumerate(a,1) if not v)
table='Dataset,Window,Row,rentals/day\n'+'\n'.join(f'R82,{side},{j},{n}' for side,group in [('P1',a),('P2',b)] for j,(d,n,v) in enumerate(group,1))
truth=[statistics.mean(n for _,n,_ in a),statistics.mean(n for _,n,v in a if v),statistics.mean(n for _,n,_ in b)]
print(json.dumps(dict(rows=a+b,table=table,truth=truth,index=idx)))
