#!/usr/bin/env python3
"""Independent checks of reference art integrity and S11 stock balance, not factory approval."""
from pathlib import Path
from xml.etree import ElementTree as ET
from math import isclose, hypot, ceil
import json
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
B=Path(__file__).resolve().parent.parent
j=json.loads((B/'data/S11_independent_geometry.json').read_text())
count=0;gross=0;ret=0;lap=0;waste=0;cover=0;ids=[]
assert set(j['faces'])=={'F1','F2','F3','F4'}
assert [j['faces'][f]['sheetCount'] for f in ['F1','F2','F3','F4']]==[11,8,11,8]
for fid,face in j['faces'].items():
 seen=[];rr=0;ww=0;ll=0
 for sh in face['sheets']:
  count+=1;ids.append(sh['id']);G=sh['sourceBlank']['grossWidthMm'];L=sh['sourceBlank']['lengthMm'];assert G==1150 and L==6000
  saved=Polygon(sh['keepPolygonLocal']);blank=box(0,0,G,L)
  assert saved.area>0 and blank.difference(saved).area>=0
  assert saved.difference(blank).area<1e-7
  assert isclose(saved.area,sh['keepAreaMm2'],abs_tol=1e-6)
  removed=blank.difference(saved)
  assert isclose(removed.area,sh['wasteAreaMm2'],abs_tol=1e-6)
  assert isclose(saved.union(removed).area,blank.area,abs_tol=1e-5)
  assert isclose(saved.intersection(removed).area,0,abs_tol=1e-7)
  # Local chart placement x = source-local x + current strip u origin; y_true unchanged.
  globalpoly=Polygon(sh['keepPolygonFace']); assert isclose(saved.area,globalpoly.area,abs_tol=1e-6)
  newlap=globalpoly.intersection(unary_union(seen)).area if seen else 0
  assert isclose(newlap,sh['lapAreaMm2'],abs_tol=1e-6)
  seen.append(globalpoly); rr+=saved.area;ww+=removed.area;ll+=newlap
  gross+=blank.area;ret+=saved.area;lap+=newlap;waste+=removed.area
  assert sh['selectedLengthMm']<=6000
 polyarea=unary_union(seen).area
 assert isclose(polyarea,face['roofAreaMm2'],abs_tol=1e-5)
 assert isclose(rr-ll,face['roofAreaMm2'],abs_tol=1e-5)
 assert isclose(rr,face['retainedAreaMm2'],abs_tol=1e-5)
 assert isclose(ww,face['wasteAreaMm2'],abs_tol=1e-5)
 cover+=polyarea
assert count==38 and len(set(ids))==38
assert count*6000==228000
assert isclose(gross,262200000,abs_tol=1e-6)
assert isclose(ret,129532491.16055443,abs_tol=1e-4)
assert isclose(lap,5591365.66360015,abs_tol=1e-4)
assert isclose(cover,123941125.49695429,abs_tol=1e-4)
assert isclose(waste,132667508.83944556,abs_tol=1e-4)
assert isclose(gross,ret+waste,abs_tol=1e-4)
assert isclose(ret,cover+lap,abs_tol=1e-4)
q=j['faces']['F2']['sheets'][3]
assert q['id']=='F2-04' and q['uStart']==3300 and q['uEnd']==4450 and q['selectedLengthMm']==4250
assert isclose(q['needLengthMm'],3000*2**.5,abs_tol=1e-9)
assert isclose(q['keepAreaMm2'],4511783.205708415,abs_tol=1e-6)
assert ceil(hypot(4000,4492)/10)*10==6020
# Artifacts and canonical SVG parser
svgs=sorted((B/'svg').glob('*.svg'));pngs=sorted((B/'png').glob('*.png'))
assert len(svgs)==len(pngs)==10
for f in svgs:
 tree=ET.parse(f)
 assert tree.getroot().tag.endswith('svg')
 assert (B/'png'/f'{f.stem}.png').exists()
 txt=f.read_text()
 assert '&nbsp;' not in txt
for name,need in [('03_F2-04_source_cut',['A:','C:','700 мм','4 250 мм','6 000 мм']),
  ('04_T17_trapezoid_orientation',['4 500','6 000','500 мм','2 000 мм']),('08_no_partial_purchase',['6 014,820','6 020'])]:
 s=(B/'svg'/f'{name}.svg').read_text()
 for n in need:assert n in s,(name,n)
# F2 orientation presence in figure; mobile genuinely declares width 390 px
assert 'E1→E2' in (B/'svg/03_F2-04_source_cut.svg').read_text()
assert '390px' in (B/'svg/06_mobile_sheet_navigation.svg').read_text()
print('MAIN KIT QA PASS: 38 source polygons; per-source partition; side lap union; 4-face total; 10 standalone SVG/XML; 10 PNG; S11/T17 labels and mobile width.')
