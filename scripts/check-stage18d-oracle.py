"""Independent Shapely check of FINAL runtime allocation, not just the design JSON.
Run with PYTHONPATH=verification/stage18d/qa-deps using Python 3.14.
The Main oracle is read-only; no JS geometry/validation helper is imported.
"""
from pathlib import Path
from itertools import combinations
import json,copy,csv
from shapely.geometry import Polygon,box
from shapely.affinity import translate
from shapely.ops import unary_union

ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage18d'
KIT=OUT/'design/Stage18D_Main_CoCut_DesignKit/oracle'
BASE=json.loads((KIT/'HAPPY_S13_10000_8000_3000.json').read_text('utf-8'))
WITNESS=json.loads((KIT/'PLANNED_20_SOURCES_P13.json').read_text('utf-8'))
REGIONS=json.loads((KIT/'INDEPENDENT_20_SOURCE_REGIONS.json').read_text('utf-8'))
EPS=1e-5
def near(a,b): assert abs(a-b)<EPS,(a,b)
def check(plan,snapshot):
    assert snapshot['metrics']['blankCount']==36
    assert snapshot['metrics']['runningLengthMm']==216000
    assert snapshot['metrics']['grossAreaMm2']==248400000
    assert snapshot['offcutReuseAllowed'] is snapshot['orderExportAllowed'] is False
    assert plan['status']=='MATH_ONLY_UNVERIFIED_OPERATIONS'
    for k in ['coCutEnabled','offcutReuseAllowed','orderExportAllowed','factoryVerified','newEndLapsOnRoof','reuseOfDiagonalOffcuts']:assert plan[k] is False,k
    assert plan['kerfMm'] is None and plan['edgePermission']=='UNKNOWN' and plan['materialSku']=='UNVERIFIED'
    assert len(plan['sources'])==20
    byid={s['sheetId']:s for s in BASE['sheets']}; actual={s['id']:s for s in snapshot['schedule']}
    assert len(byid)==len(actual)==36
    sheetids=[];ids=set();rows=[];total_kept=total_removed=0
    for i,src in enumerate(plan['sources']):
        ref=WITNESS['sources'][i]; sid=src['plannedSourceId']; assert sid==ref['plannedSourceId']
        assert sid not in ids and sid not in {r['sourceBlank']['id'] for r in actual.values()};ids.add(sid)
        assert (src['grossWidthMm'],src['nominalSourceLengthMm'])==(1150,6000)
        assert src['factoryVerified'] is False
        assert [p['sheetId'] for p in src['pieces']]==[p['sheetId'] for p in ref['pieces']]
        blank=box(0,0,1150,6000);allparts=[];kept=[];at=0;removal=[]
        for j,p in enumerate(src['pieces']):
            s=byid[p['sheetId']];r=actual[p['sheetId']];sheetids.append(p['sheetId'])
            assert p['faceId']==src['faceId']==s['faceId']
            assert p['baseSourceBlankId']==r['sourceBlank']['id']==p['sheetId']+'-B6000'
            mm=s['selectedLengthMm'];assert p['selectedLengthMm']==r['lengthMm']==mm
            assert (p['sourceStartMm'],p['sourceEndMm'])==(at,at+mm)
            assert p['localToSource']==dict(xOffsetMm=0,yOffsetMm=at,rotateDeg=0,mirrorX=False,mirrorY=False)
            assert p['newCutEndStatus']==('UNVERIFIED_NEW_EAVE_EDGE' if j else 'SOURCE_END_ASSUMPTION_UNVERIFIED')
            original=Polygon(s['retainedLocalPolygon']); runtime=Polygon(r['installedFootprint']['polygon'])
            near(original.symmetric_difference(runtime).area,0)
            expected=translate(original,yoff=at); ppoly=Polygon(p['retainedPolygon'])
            assert ppoly.is_valid;near(ppoly.symmetric_difference(expected).area,0)
            slot=box(0,at,1150,at+mm);near(ppoly.difference(slot).area,0)
            regs=[]
            for rem in p['slotRemovedRegions']:
                assert rem['regionId'] not in ids;ids.add(rem['regionId']);assert rem['reusable'] is False
                poly=Polygon(rem['polygon']);assert poly.is_valid;near(poly.area,rem['areaMm2']);regs.append(poly)
            near(unary_union(regs).symmetric_difference(slot.difference(expected)).area,0)
            kept.append(ppoly);allparts.append(ppoly);allparts.extend(regs);removal.extend(regs);at+=mm
        assert at<=6000 and at==src['cutLengthSumMm'];assert src['fullWidthTailLengthMm']==6000-at
        assert src['tailRegionId'] not in ids;ids.add(src['tailRegionId'])
        tail=Polygon(src['fullWidthTailPolygon']);near(tail.symmetric_difference(box(0,at,1150,6000)).area,0)
        allparts.append(tail);removal.append(tail)
        for a,b in combinations(allparts,2):near(a.intersection(b).area,0)
        near(unary_union(allparts).symmetric_difference(blank).area,0)
        k=sum(p.area for p in kept);rem=sum(p.area for p in removal)
        near(k+rem,6900000);near(k,src['retainedAreaMm2']);near(rem,src['removedAreaMm2'])
        main=REGIONS['sources'][i];near(k,main['retainedAreaMm2']);near(rem,main['slotContourRemovalMm2']+main['tailAreaMm2'])
        total_kept+=k;total_removed+=rem
        rows.append(dict(sourceID=sid,sheetIDs=' + '.join(p['sheetId'] for p in src['pieces']),grossMm2=6900000,keptMm2=k,removedMm2=rem,tailMm=6000-at,partitionSymdiffMm2=unary_union(allparts).symmetric_difference(blank).area))
    assert len(sheetids)==len(set(sheetids))==36 and set(sheetids)==set(byid)
    near(total_kept,BASE['metrics']['retainedAreaMm2']);near(total_removed,REGIONS['totalRemovedAreaMm2'])
    near(total_kept+total_removed,138000000)
    assert sum(s['selectedLengthMm']>3000 for s in byid.values())==20
    assert len([s for s in plan['sources'] if len(s['pieces'])==2])==16
    assert min(s['fullWidthTailLengthMm'] for s in plan['sources'] if len(s['pieces'])==2)==350
    assert sum(s['fullWidthTailLengthMm'] for s in plan['sources'])==10440
    return rows

plan=json.loads((OUT/'allocation.json').read_text('utf-8'));snapshot=json.loads((OUT/'snapshot.json').read_text('utf-8'))
rows=check(plan,snapshot)
mutations={
 'duplicate sheet':lambda p:p['sources'][0]['pieces'][1].update(sheetId='F1-05'),
 'missing piece':lambda p:p['sources'][0]['pieces'].pop(),
 'duplicate source':lambda p:p['sources'][1].update(plannedSourceId='P13-SRC-01'),
 'working width substituted':lambda p:p['sources'][0].update(grossWidthMm=1100),
 'stale length':lambda p:p['sources'][0]['pieces'][0].update(selectedLengthMm=4990),
 'mirror':lambda p:p['sources'][0]['pieces'][1]['localToSource'].update(mirrorY=True),
 'cross-face':lambda p:p['sources'][0].update(faceId='F2'),
 'altered kept':lambda p:p['sources'][0]['pieces'][0]['retainedPolygon'][0].__setitem__(0,1),
 'removal hole':lambda p:p['sources'][0]['pieces'][0]['slotRemovedRegions'].pop(),
 'overrun':lambda p:p['sources'][0]['pieces'][1].update(sourceEndMm=6001),
 'kerf assumed':lambda p:p.update(kerfMm=400),
 'edge forbidden':lambda p:p.update(edgePermission='FORBIDDEN'),
 'diagonal reuse':lambda p:p.update(reuseOfDiagonalOffcuts=True),
 'order permission':lambda p:p.update(orderExportAllowed=True),
 'factory claimed':lambda p:p.update(factoryVerified=True),
}
rejected=[]
for name,edit in mutations.items():
    p=copy.deepcopy(plan);edit(p)
    try:check(p,snapshot)
    except (AssertionError,KeyError,ValueError):rejected.append(name)
    else:raise AssertionError('accepted corruption '+name)
with (OUT/'source-balances.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
result=dict(status='PASS',sources=20,sheets=36,independentOfRuntimeHelpers=True,sourcePartitions=rows,negativeCasesRejected=rejected,nominalOnly=True,kerfVerified=False,orderExportAllowed=False)
(OUT/'runtime-oracle.json').write_text(json.dumps(result,indent=2)+'\n')
print('PASS: final runtime vs Main: 36 sheet identities, 20 disjoint complete partitions; 15/15 corrupted runtime allocations rejected. No factory claim.')
