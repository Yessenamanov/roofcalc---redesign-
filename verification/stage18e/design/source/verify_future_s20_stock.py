#!/usr/bin/env python3
"""Independent S20 3-face stock reviewer, expects a future full runtime stock snapshot JSON.
Usage: python source/verify_future_s20_stock.py /path/to/future_s20_snapshot.json
Requires Shapely. No modifications to application, disk data or future snapshot.
"""
import sys,json
from pathlib import Path
from shapely.geometry import Polygon, box
from shapely.affinity import translate
from shapely.ops import unary_union

DIR=Path(__file__).resolve().parents[1]
ref=json.loads((DIR/'oracle/S20_12000_8000_3000_MAIN_INDEPENDENT.json').read_text())
ORACLE={r['sheetId']:(r,s) for r,s in zip(ref['sheets'],ref['sources'])}


def check(s):
    assert s['input']['template']=='S20'
    assert s['input']['params']=={'L':'12000','W':'8000','r':'4000','h':'3000','c':'3000'}
    assert s['input']['grossWidthMm']=='1150' and s['input']['workingWidthMm']=='1100' and s['input']['stepMm']=='10'
    assert s['kind']=='CONNECTED_ROOF_DRAFT' and s['status']=='DRAFT'
    assert s['factoryStatus']=='UNVERIFIED_PROFILE'
    assert s['supply']['mode']=='STANDARD_6000'
    for k in ('orderExportAllowed','offcutReuseAllowed'):
        assert s[k] is False,(k,'must remain false')
    assert len(s['faces'])==len(s['drawings'])==3
    assert len(s['schedule'])==len(ORACLE)==30
    assert s['metrics']['blankCount']==30
    assert abs(s['metrics']['runningLengthMm']-180000)<1e-5
    assert abs(s['metrics']['grossAreaMm2']-207000000)<1e-5
    assert s['geometryInput']['model']['faces']==[['E0','E1','R1','R0'],['E1','E2','R1'],['E2','E3','R0','R1']]
    kinds=[e['kind'] for e in s['edges']]
    assert (kinds.count('EXTERIOR'),kinds.count('RIDGE'),kinds.count('HIP'))==(5,1,2)
    assert {tuple(sorted(e['vertexIds'])) for e in s['edges'] if e['kind']=='RIDGE'}=={('R0','R1')}
    assert {tuple(sorted(e['vertexIds'])) for e in s['edges'] if e['kind']=='HIP'}=={('E1','R1'),('E2','R1')}
    assert {tuple(sorted(e['vertexIds'])) for e in s['edges'] if e['kind']=='EXTERIOR'}=={('E0','E1'),('E0','R0'),('E1','E2'),('E2','E3'),('E3','R0')}
    assert not any('F4' in str(row.get('id')) for row in s['schedule'])
    ids=set();faces={};gross=retained=removed=lap=0
    def unique(v):
        assert isinstance(v,str) and v and v not in ids,('repeated ID',v)
        ids.add(v)
    for row in s['schedule']:
        identifier=row['id'];assert identifier in ORACLE
        expected,source=ORACLE[identifier]
        unique(identifier)
        assert row['faceId']==expected['faceId'] and row['sequence']==expected['sequence']
        assert row['lengthMm']==source['selectedLengthMm']<=6000
        assert row['sourceBlank']['id']==source['sourceBlankId']
        assert row['sourceBlank']['lengthMm']==6000 and row['sourceBlank']['widthMm']==1150
        unique(row['sourceBlank']['id'])
        kept=Polygon(row['installedFootprint']['polygon'])
        target=Polygon(source['keptPolygonLocalMm'])
        assert kept.is_valid and kept.area>0 and kept.symmetric_difference(target).area<2e-5,(identifier,'kept mismatch')
        blank=box(0,0,1150,6000)
        assert blank.buffer(1e-7).covers(kept)
        chunks=[]
        for o in row['offcuts']:
            unique(o['id'])
            assert o['sheetId']==identifier and o['sourceBlankId']==row['sourceBlank']['id']
            assert o['reusable'] is False
            piece=Polygon(o['polygon'])
            assert piece.is_valid and piece.area>0
            assert abs(piece.area-o['areaMm2'])<2e-5
            assert blank.buffer(1e-7).covers(piece) and kept.intersection(piece).area<2e-6
            chunks.append(piece)
        for i,p in enumerate(chunks):
            for q in chunks[i+1:]:assert p.intersection(q).area<2e-6,(identifier,'overlapping removed')
        assert blank.symmetric_difference(unary_union([kept,*chunks])).area<2e-5,(identifier,'partition incomplete')
        assert abs(row['retainedAreaMm2']-kept.area)<2e-5
        assert abs(row['removedAreaMm2']-sum(p.area for p in chunks))<2e-5
        assert abs(row['lapAreaMm2']-source['sideLapAreaMm2'])<2e-5
        assert abs(row['newCoverAreaMm2']-source['newCoverAreaMm2'])<2e-5
        global_shape=translate(kept,xoff=expected['stripUMm'][0])
        assert global_shape.symmetric_difference(Polygon(row['globalPolygon'])).area<2e-5
        faces.setdefault(row['faceId'],[]).append(global_shape)
        gross+=blank.area;retained+=kept.area;removed+=sum(p.area for p in chunks);lap+=row['lapAreaMm2']
        assert len(row['cutOperations'])>0 and any(c['kind']=='SOURCE_LENGTH' for c in row['cutOperations'])
        for c in row['cutOperations']:
            assert c['sheetId']==identifier and c['status']=='UNVERIFIED'
            unique(c['id'])
    for f in ref['faces']:
        union=unary_union(faces[f['faceId']]);expected=Polygon(f['localTruePolygonMm'])
        assert union.symmetric_difference(expected).area<2e-5,(f['faceId'],'cover gap')
    assert abs(gross-retained-removed)<2e-5
    assert abs(retained-lap-ref['metrics']['roofCoverAreaMm2'])<2e-5
    assert abs(retained-ref['metrics']['retainedAreaMm2'])<2e-5
    assert abs(removed-ref['metrics']['removedAreaMm2'])<2e-5
    return dict(sheets=30,uniqueIds=len(ids),grossMm2=gross,retainedMm2=retained,removedMm2=removed)

if __name__=='__main__':
    assert len(sys.argv)==2,'Provide one future runtime S20 stock snapshot JSON'
    stock=json.loads(Path(sys.argv[1]).read_text());print('FUTURE S20 STOCK ACCEPTANCE:',check(stock))
