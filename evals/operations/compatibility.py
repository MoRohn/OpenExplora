from copy import deepcopy
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'ops'))
from compatibility import check

record = dict(commit='a'*40, revision='b'*64, format='openexplora-site/1', schema=3, policy=dict(retention="inactive-90d"),
              reads=[1, 2, 3], records=[1, 2, 3, 4, 5], config=1, version='0.1.0',
              mac=dict(version='0.1.0', format='openexplora-mac/1',
                       editions={k: dict(sha256=v*64, accepted=True, bytes=32)
                                 for k, v in [('Standard', '1'), ('Lite', '2')]}))
for old in [None, record]:
    check(record, record['commit'], record['revision'], old)
for field, value in [('config', 2), ('reads', [1]), ('schema', 1), ('records', [1]),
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

old = deepcopy(record)
old['mac'].update(platform='darwin-arm64', build=6, commit='c'*40)
new = deepcopy(old)
new['previousMac'] = deepcopy(old['mac'])
new['mac'].update(build=7, commit='d'*40)
for name, item in new['mac']['editions'].items():
    item['sha256'] = ('4' if name == 'Lite' else '5')*64
    item['url'] = f"https://openexplora.com/downloads/{item['sha256']}/OpenExplora-{name}-arm64.zip"
check(new, new['commit'], new['revision'], old)
for field in ['pin', 'mixed', 'url', 'downgrade']:
    bad = deepcopy(new)
    if field == 'pin':
        bad['previousMac']['build'] = 5
    elif field == 'mixed':
        bad['mac']['editions']['Standard'] = old['mac']['editions']['Standard']
    elif field == 'url':
        bad['mac']['editions']['Lite']['url'] = 'https://example.org/'
    else:
        bad['mac']['build'] = 5
    try:
        check(bad, new['commit'], new['revision'], old)
    except ValueError:
        continue
    raise Exception('Bad Mac transition accepted: '+field)
print('Pinned Mac pair transition passed')
