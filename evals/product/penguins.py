"""Independent, out-of-domain comparator. See docs/PRODUCT.md for attribution."""
from pathlib import Path
from statistics import mean
import csv,sys,hashlib,json
file=Path(sys.argv[1])
assert hashlib.sha256(file.read_bytes()).hexdigest()=='f204db2c753b0937caac3cb35258562c14f073e4bbc76be24b4c51ce22767a93'
rows=[(i,r['sex'],int(r['body_mass_g']),r['island']) for i,r in enumerate(csv.DictReader(file.open()),2)
      if r['species']=='Adelie' and r['sex'] in ('male','female') and r['body_mass_g']!='NA']
def average(key,group):
    return mean(m for _,sex,m,island in rows if sex==group and key in ('All observations',island))
answer={k:average(k,'male')-average(k,'female') for k in ['All observations',*sorted(set(i for *_,i in rows))]}
text='Row,Sex,Mass g,Condition\n'+'\n'.join(','.join(map(str,r)) for r in rows)
Path('evals/product/penguins.json').write_text(json.dumps(dict(text=text,answer=answer),indent=2)+'\n')
print(len(rows),answer)
