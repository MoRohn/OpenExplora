"""Pin public sources, remove metadata and build bounded, disjoint replay episodes."""
import csv
import hashlib
import io
import json
import random
import re
import statistics
import sys
import tarfile
import zipfile
from pathlib import Path

import duckdb
import xlrd

root = Path(sys.argv[1])
out = Path(sys.argv[2])
manifest = json.loads(Path(__file__).with_name('inputs.json').read_text())
for name, info in manifest.items():
    if hashlib.sha256((root/name).read_bytes()).hexdigest() != info['sha256']:
        raise ValueError('Changed input '+name)

def hash_of(s):
    return hashlib.sha256(str(s).encode()).hexdigest()

def member(n, name):
    with zipfile.ZipFile(root/(str(n)+'.zip')) as z:
        return z.read(name)

def rows(n, name, space=False):
    for line in member(n, name).decode('latin1').splitlines():
        if line.strip() and line.lstrip()[0] not in '%@':
            yield line.split() if space else next(csv.reader([line]))

data = {}
def add(name, question, headings, items, group):
    assert 8 <= len(items) <= 96
    s = io.StringIO()
    w = csv.writer(s, lineterminator='\n')
    w.writerow(headings)
    w.writerows(items)
    if len(s.getvalue().encode('utf-16-le'))>59000:
        return False
    data.setdefault(name,[]).append(dict(question=question, text=s.getvalue().strip(),group=hash_of(group)))
    return True

def numeric(name, question, labels, values, target='Confirmed', limit=180):
    # Exact duplicate inputs stay together. Exclude conflicting records instead of inventing a label.
    by_input = {}
    for v,y in values:
        k = tuple(float(a) for a in v)
        if k in by_input and by_input[k]!=y:
            by_input[k]=None
        else:
            by_input[k]=y
    pairs=[(v,y) for v,y in by_input.items() if y is not None]
    random.Random('oe-inquiry-1/'+name).shuffle(pairs)
    head=['Sample' if target=='Confirmed' else 'Design']+labels+[target]
    size=limit*2 if name in ('pulsars','gpu') else limit
    for i in range(0,min(len(pairs)-31,32*size),32):
        block=pairs[i:i+32]
        items=[[f'R{j+1}',*v,y] for j,(v,y) in enumerate(block)]
        assert add(name if i<32*limit else name+'-new',question,head,items,(name,i))

def fields(n):
    return ['Reading '+str(i+1) for i in range(n)]

numeric('pulsars','Which radio candidates should we inspect first to find confirmed pulsars?',
        [f'{a} {b}' for a in ('Profile','Dispersion') for b in ('mean','deviation','kurtosis','skew')],
        ((r[:-1],int(r[-1])) for r in rows(372,'HTRU_2.csv')))
numeric('landsat','Which satellite samples should we inspect to find class 4?',fields(36),
        ((r[:-1],int(r[-1]=='4')) for r in rows(146,'sat.trn',True)))
numeric('grain','Which grains should we inspect for Cammeo?', ['Area','Perimeter','Major axis','Minor axis','Eccentricity','Convex area','Extent'],
        ((r[:-1],int(r[-1]=='Cammeo')) for r in rows(545,'Rice_Cammeo_Osmancik.arff')))
numeric('wilt','Which remote observations carry the reviewed wilt label?',fields(5),
        ((r[1:],int(r[0]=='w')) for r in list(rows(285,'training.csv'))[1:]))
numeric('radar','Where should we check for good radar returns?',fields(34),
        ((r[:-1],int(r[-1]=='g')) for r in rows(52,'ionosphere.data')))
numeric('glass','Which specimens should we inspect first to find class 2 glass?',fields(9),
        ((r[1:-1],int(r[-1]=='2')) for r in rows(42,'glass.data')))
numeric('handwriting','Which pen trajectories should we inspect to find the digit 8?',fields(16),
        ((r[:-1],int(int(r[-1])==8)) for r in rows(81,'pendigits.tes')))
numeric('gpu','Which kernel configurations run fastest for a given work group size?',
        ['Cost threads']+fields(12),
        (([int(r[3])*int(r[4]),*r[:3],*r[5:14]],statistics.median(map(float,r[14:]))) for r in list(rows(440,'sgemm_product.csv'))[1:]),'Minimize runtime ms')
concrete=xlrd.open_workbook(file_contents=member(165,'Concrete_Data.xls')).sheet_by_index(0)
numeric('concrete','Which tested mixes give the most compressive strength for less cement?',
        ['Cost cement kg per m3','Slag','Fly ash','Water','Plasticizer','Aggregate','Fine aggregate','Age days'],
        ((r[:-1],r[-1]) for r in (concrete.row_values(i) for i in range(1,concrete.nrows))),'Maximize strength MPa')
numeric('airfoil','Which airfoil tests have lower sound levels at shorter chord lengths?',
        ['Cost chord m','Frequency','Angle','Speed','Thickness'],
        (([r[2],r[0],r[1],r[3],r[4]],float(r[-1])) for r in rows(291,'airfoil_self_noise.dat',True)),'Minimize sound dB')
numeric('yacht','Which hull measurements combine low resistance and higher Froude number?',
        ['Cost inverse Froude']+fields(5),
        (([1/float(r[5]),*r[:5]],float(r[6])) for r in rows(243,'yacht_hydrodynamics.data',True)),'Minimize relative resistance')
numeric('cpu','Which processor measurements combine high performance with smaller cache?',
        ['Cost cache KB','Cycle','Min memory','Max memory','Min channels','Max channels'],
        (([r[5],*r[2:5],*r[6:8]],float(r[8])) for r in rows(29,'machine.data')),'Maximize published performance')
numeric('cars','Which vehicles combine fuel economy and shorter acceleration times?',
        ['Cost acceleration s','Cylinders','Displacement','Horsepower','Weight','Model year'],
        (([r[5],*r[1:5],r[6]],float(r[0])) for r in rows(9,'auto-mpg.data',True) if '?' not in r[:7]),'Maximize miles per gallon')

def clean(t):
    return ' '.join(t.split())

seen=set()
def paper(name, ident, q, parts, gold):
    if not q or len(q)>1800 or not 8<=len(parts)<=96 or not gold or not gold.issubset(set(range(len(parts)))):
        return
    key=hash_of(clean(q).lower())
    if key in seen:
        return
    items=[[f'P{i+1}',clean(title)[:160],clean(s),int(i in gold)] for i,(title,s) in enumerate(parts)]
    if len({(r[1],r[2]) for r in items})!=len(items):
        return
    if any(not r[2] or len(r[2])>4000 for r in items):
        return
    if add(name,clean(q),['Passage','Document','Text','Required'],items,ident):
        seen.add(key)
        return True

for archive,split in [('qt','test'),('qasper','train'),('qasper','dev')]:
    papers=json.load(tarfile.open(root/(archive+'.tgz')).extractfile(f'qasper-{split}-v0.3.json'))
    for code,p in sorted(papers.items()):
        parts=[(s['section_name'] or 'Body',v) for s in p['full_text'] for v in s['paragraphs'] if clean(v)]
        db={clean(v):i for i,(_,v) in enumerate(parts)}
        if len(db)!=len(parts):
            continue
        for qa in p['qas']:
            refs=next((a['answer']['evidence'] for a in qa['answers'] if not a['answer']['unanswerable'] and a['answer']['evidence']),[])
            if not all(clean(v) in db for v in refs):
                continue
            if paper('papers-'+('new' if split=='dev' else split),code,qa['question'],parts,{db[clean(v)] for v in refs}):
                break

# Explicitly restrict the multi-document collection to arts, sports and geography.
for file,split in [('hot','test'),('train','train'),('hot','new')]:
    db=duckdb.connect()
    db.execute('SET threads=1')
    it=db.execute('select id,question,supporting_facts,context from read_parquet(?) order by id',[str(root/(file+'.parquet'))])
    while (row:=it.fetchone()) and len(data.get('links-'+split,[]))<450:
        key,q,g,c=row
        if not re.search(r'\b(film|novel|actor|director|singer|song|album|city|country|river|mountain|football|baseball|basketball|author|book|artist|composer|stadium)\b',q,re.I):
            continue
        gold=set(zip(g['title'],g['sent_id']))
        if len(set(g['title']))<2:
            continue
        parts=[(title,i,s) for title,lines in zip(c['title'],c['sentences']) for i,s in enumerate(lines) if clean(s)]
        if not gold.issubset({(title,i) for title,i,_ in parts}):
            continue
        paper('links-'+split,key,q,[(t,s) for t,_,s in parts],{j for j,(title,i,_) in enumerate(parts) if (title,i) in gold})
    db.close()
for k,v in data.items():
    print(k,len(v))
    (out/(k+'.json')).write_text(json.dumps(v,ensure_ascii=False,allow_nan=False))
