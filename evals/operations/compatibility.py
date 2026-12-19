from copy import deepcopy
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'ops'))
from compatibility import check

record = dict(commit='a'*40, revision='b'*64, format='openexplora-site/1', schema=1,
              reads=[1], records=[1, 2, 3, 4, 5], config=1, version='0.1.0',
              mac=dict(version='0.1.0', format='openexplora-mac/1',
                       editions={k: dict(sha256=v*64, accepted=True, bytes=32)
                                 for k, v in [('Standard', '1'), ('Lite', '2')]}))
for old in [None, record]:
    check(record, record['commit'], record['revision'], old)
for field, value in [('config', 2), ('reads', [2]), ('schema', 2), ('records', [1]),
                     ('revision', 'outdated'), ('commit', 'different'), ('mac', None)]:
    bad = deepcopy(record)
    if field == 'mac':
        bad['mac']['editions']['Lite']['sha256'] = '3'*64
    else:
        bad[field] = value
    try:
        check(bad, record['commit'], record['revision'], record)
    except ValueError:
        continue
    raise Exception('Bad release accepted: '+field)
print('Compatible pair accepted and seven incompatible variants rejected')
