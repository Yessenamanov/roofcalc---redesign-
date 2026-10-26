#!/usr/bin/env python3
# Stage 18E — independent polygon oracle validator. Requires shapely>=2.
import json,math,sys
from pathlib import Path
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
p=Path(__file__).resolve().parents[1]/'oracle'/'S20_12000_8000_3000_MAIN_INDEPENDENT.json'
j=json.loads(p.read_text());assert j['meta']['stage']=='18E_DESIGN_ONLY';assert not j['meta']['orderExportAllowed']
G=1150;N=30;ids=set();total={'retained':0.,'removed':0.,'lap':0.,'new':0.}
assert len(j['sources'])==N==len(j['sheets']) and [f['sourceCount'] for f in j['faces']]==[11,8,11]
for source,row in zip(j['sources'],j['sheets']):
 sid=source['sheetId'];assert sid==row['sheetId'];assert sid not in ids;ids.add(sid)
 blank=box(0,0,1150,6000);kept=Polygon(source['keptPolygonLocalMm']);assert kept.is_valid and kept.area>0 and blank.buffer(1e-7).covers(kept)
 offcuts=[]
 for r in source['removedPolygons']:
  assert r['id'] not in ids;ids.add(r['id']);q=Polygon(r['polygonMm']);assert q.is_valid and q.area>0
  assert abs(q.area-r['areaMm2'])<1e-6 and kept.intersection(q).area<1e-6
  offcuts.append(q)
 assert source['sourceBlankId'] not in ids;ids.add(source['sourceBlankId'])
 for k in range(len(offcuts)):
  for m in range(k+1,len(offcuts)):assert offcuts[k].intersection(offcuts[m]).area<1e-6
 assert blank.symmetric_difference(unary_union([kept]+offcuts)).area<2e-6
 assert abs(blank.area-kept.area-sum(x.area for x in offcuts))<1e-5
 assert source['selectedLengthMm']<=6000
 for key,target in [('retained','retainedAreaMm2'),('removed','removedAreaMm2'),('lap','sideLapAreaMm2'),('new','newCoverAreaMm2')]:total[key]+=source[target]
metrics=j['metrics'];assert metrics['uniqueSheetSourceAndOffcutIds']==len(ids)
assert abs(N*1150*6000-total['retained']-total['removed'])<1e-5
assert abs(total['retained']-total['lap']-metrics['roofCoverAreaMm2'])<1e-5
assert abs(total['retained']-metrics['retainedAreaMm2'])<1e-5
assert abs(total['new']-metrics['roofCoverAreaMm2'])<1e-5
# Numeric factory-stock edge comparison using exact integer squared inequalities.
def chosen_max(h,c):
 values=[4000*4000+h*h,c*c+h*h]
 return 10*max(math.isqrt(n)//10+(1 if (math.isqrt(n)//10*10)**2<n else 0) for n in values)
for h,c,exp in [(3000,3000,5000),(4472,3000,6000),(4473,3000,6010),(3000,5196,6000),(3000,5200,6010)]:
 assert chosen_max(h,c)==exp,(h,c,chosen_max(h,c),exp)
print('MAIN S20 polygon+ID+balance oracle PASS:',len(j['sources']),'sources;',len(ids),'unique IDs;',total)
