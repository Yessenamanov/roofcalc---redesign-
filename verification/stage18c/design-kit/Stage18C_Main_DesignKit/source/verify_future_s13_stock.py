#!/usr/bin/env python3
"""Independent Main-style verification of FUTURE S13 stock snapshot vs oracle.
Usage: python source/verify_future_s13_stock.py future_snapshot.json
This script does not activate stock, change code, or inspect a real project DB.
Requires shapely; validates geometry beyond totals/ID existence.
"""
import sys,json,math
from pathlib import Path
from shapely.geometry import Polygon,box
from shapely.affinity import translate
from shapely.ops import unary_union
R=Path(__file__).resolve().parents[1]
assert len(sys.argv)==2,'Supply one future runtime stock snapshot JSON'
s=json.loads(Path(sys.argv[1]).read_text()); ref=json.loads((R/'oracle/HAPPY_S13_10000_8000_3000.json').read_text())
assert s['input']['template']=='S13' and s['supply']['mode']=='STANDARD_6000'
assert s['status']=='DRAFT' and s['factoryStatus']=='UNVERIFIED_PROFILE'
assert s['orderExportAllowed'] is False and s['offcutReuseAllowed'] is False
assert s['metrics']['blankCount']==36
assert abs(s['metrics']['runningLengthMm']-216000)<1e-5
assert abs(s['metrics']['grossAreaMm2']-248400000)<1e-5
ids=set()
def unique(v):
    assert isinstance(v,str) and len(v)>1 and v not in ids,('duplicate ID',v)
    ids.add(v)
expected={x['sheetId']:x for x in ref['sheets']}
rows=s['schedule']; assert {r['id'] for r in rows}==set(expected)
face_polys={};full_blank=box(0,0,1150,6000);g_ret=g_remove=g_lap=0
for row in rows:
    exp=expected[row['id']];assert row['faceId']==exp['faceId']
    unique(row['id']); assert row['sourceBlank']['id']==row['id']+'-B6000';unique(row['sourceBlank']['id'])
    assert row['sourceBlank']['lengthMm']==6000 and row['sourceBlank']['widthMm']==1150
    assert row['lengthMm']==exp['selectedLengthMm']
    keep=Polygon(row['installedFootprint']['polygon'])
    target=Polygon(exp['retainedLocalPolygon'])
    assert keep.is_valid and keep.area>0 and keep.symmetric_difference(target).area<1e-5,(row['id'],'kept')
    assert full_blank.covers(keep),(row['id'],'outside blank')
    pieces=[]
    for o in row['offcuts']:
        unique(o['id']);assert o['sheetId']==row['id'] and o['sourceBlankId']==row['sourceBlank']['id']
        assert o['reusable'] is False
        p=Polygon(o['polygon']);assert p.is_valid and p.area>0
        assert abs(p.area-o['areaMm2'])<0.00001
        assert full_blank.covers(p) and p.intersection(keep).area<1e-6
        pieces.append(p)
    for c in row['cutOperations']:
        unique(c['id']);assert c['status']=='UNVERIFIED' and c['sheetId']==row['id']
    for i,p in enumerate(pieces):
        for other in pieces[i+1:]:assert p.intersection(other).area<1e-6,(row['id'],'offcut overlap')
    assert abs(unary_union([keep,*pieces]).symmetric_difference(full_blank).area)<0.00001,(row['id'],'blank partition')
    assert abs(row['retainedAreaMm2']-keep.area)<0.00001
    assert abs(row['removedAreaMm2']-sum(p.area for p in pieces))<0.00001
    assert abs(row['lapAreaMm2']-exp['sideLapAreaMm2'])<0.00001
    assert abs(row['newCoverAreaMm2']-exp['newCoverAreaMm2'])<0.00001
    g_ret+=keep.area;g_remove+=sum(p.area for p in pieces);g_lap+=row['lapAreaMm2']
    globalPolygon=translate(keep,xoff=exp['uLeftMm'])
    assert globalPolygon.symmetric_difference(Polygon(row['globalPolygon'])).area<1e-5
    face_polys.setdefault(row['faceId'],[]).append(globalPolygon)
for f in ref['faces']:
    fid=f['faceId'];B=f['baseMm'];H=f['trueHeightMm'];target=Polygon([(0,0),(B,0),(B/2,H)])
    union=unary_union(face_polys[fid])
    assert union.symmetric_difference(target).area<1e-5,(fid,'gap/overflow')
assert abs(g_ret+g_remove-248400000)<0.00005
assert abs(g_ret-g_lap-ref['metrics']['coverAreaMm2'])<0.00005
assert len(ids)==len(set(ids))
print('S13 MAIN STOCK ORACLE: PASS 36 complete source partitions, connected XYZ face contours, ids',len(ids),'gross/retained/lap/removed, reuse OFF')
