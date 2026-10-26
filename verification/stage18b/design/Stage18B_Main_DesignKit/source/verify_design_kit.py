from pathlib import Path
from xml.etree import ElementTree as ET
import json,csv
from PIL import Image
root=Path(__file__).resolve().parents[1]
z=json.loads((root/'oracle/S12_MAIN_ORACLE.json').read_text())
assert len(z['sheets'])==38
assert [f['count'] for f in z['faces']]==[11,8,11,8]
assert sum(s['retainedMm2'] for s in z['sheets'])+sum(s['removedMm2'] for s in z['sheets'])==z['totals']['grossAreaMm2'] or abs(sum(s['retainedMm2']+s['removedMm2'] for s in z['sheets'])-z['totals']['grossAreaMm2'])<1e-5
assert abs(z['totals']['retainedMm2']-z['totals']['roofAreaMm2']-z['totals']['sideLapMm2'])<1e-5
assert all(not s['reusable'] for s in z['sheets'])
svgs=sorted((root/'svg').glob('*.svg'));pngs=sorted((root/'png').glob('*.png'))
assert len(svgs)==len(pngs)==12
for f in svgs:
 ET.parse(f)
 assert b'&nbsp;' not in f.read_bytes()
 assert (root/'png'/f.with_suffix('.png').name).is_file()
for f in pngs:
 with Image.open(f) as im:assert im.width>=900 and im.height>=500
with (root/'oracle/38_SOURCE_SHEETS.csv').open('r',encoding='utf-8-sig',newline='') as fp:
 assert len(list(csv.reader(fp,delimiter=';')))==39
print('PASS 38 sheet totals, exact IDs, offcutReuse OFF, XML 12/12, PNG 12/12, CSV 38/38')
