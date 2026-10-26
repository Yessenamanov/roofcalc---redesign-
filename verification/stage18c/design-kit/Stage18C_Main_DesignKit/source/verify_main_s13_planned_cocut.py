#!/usr/bin/env python3
"""Main bounded oracle: check S13 planned co-cut source allocation against original
36 unmodified roof-sheet polygons. Requires shapely. Does NOT approve factory cutting."""
import argparse
import json
from collections import Counter
from pathlib import Path
from shapely.geometry import Polygon, box
from shapely.affinity import translate
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'oracle/HAPPY_S13_10000_8000_3000.json'
PLAN = ROOT / 'oracle/PLANNED_20_SOURCES_P13.json'

def check(plan, base):
    sheets = {s['sheetId']: s for s in base['sheets']}
    assert len(sheets) == 36
    srcs = plan['sources']
    assert len(srcs) == 20
    assert plan['classification'].find('NOT_IMPLEMENTED') >= 0
    cap = plan['capability']
    for key in ['reuseOfDiagonalOffcuts', 'changeToRoofLayout', 'newEndLapsOnRoof', 'flipOrRotate','orderExportAllowed']:
        assert cap[key] is False, key
    assert cap['kerfMm'] is None and cap['sameFaceOnly'] is True
    G = base['profile']['G']; L = base['profile']['sourceLengthMm']
    assert G == 1150 and L == 6000
    seen = []
    area_kept = 0.0
    used = 0
    leftovers = 0
    two = 0
    singles = 0
    pair_slacks=[]
    for source_idx, src in enumerate(srcs, 1):
        assert src['plannedSourceId'] == f'P13-SRC-{source_idx:02d}'
        assert src['nominalSourceLengthMm'] == L and src['grossWidthMm'] == G
        piece_list=src['pieces']
        assert len(piece_list) in (1, 2)
        if len(piece_list)==2:two+=1
        else:singles+=1
        start = 0
        geometries=[]
        for item in piece_list:
            sid=item['sheetId'];seen.append(sid)
            ss=sheets[sid]
            assert src['faceId'] == ss['faceId']
            sel=ss['selectedLengthMm']
            assert int(sel)==sel and item['selectedLengthMm']==sel
            assert item['sourceStartMm']==start
            assert item['sourceEndMm']==start+sel
            tr=item['localToSource']
            assert tr=={'xOffsetMm':0,'yOffsetMm':start,'rotateDeg':0,'mirrorX':False,'mirrorY':False}
            poly=Polygon(ss['retainedLocalPolygon'])
            assert poly.is_valid and poly.area>0
            assert poly.difference(box(0,0,G,sel)).area<1e-6
            transformed=translate(poly,xoff=0,yoff=start)
            geometries.append(transformed)
            start+=sel
        assert start <= L
        assert start == src['cutLengthSumMm']
        slack = L-start
        assert slack == src['unusedFullWidthEquivalentLengthMm']
        assert src['kerfAndFactoryRulesVerified'] is False
        assert src['nominalMinimumJointKerfSlackMm'] == (slack if len(piece_list)>1 else None)
        srcblank=box(0,0,G,L)
        for i,a in enumerate(geometries):
            for b in geometries[i+1:]:
                assert a.intersection(b).area<1e-7
        kept=unary_union(geometries)
        assert kept.is_valid and kept.difference(srcblank).area < 1e-6
        removed=srcblank.difference(kept)
        assert removed.is_valid and kept.intersection(removed).area < 1e-6
        assert abs(kept.area+removed.area-L*G)<1e-5
        assert abs(kept.area-src['retainedAreaMm2'])<1e-5
        assert abs(removed.area-src['unallocatedAreaMm2'])<1e-5
        assert src['grossBlankAreaMm2']==L*G
        area_kept+=kept.area
        used+=start
        leftovers+=slack
        if len(piece_list)>1:pair_slacks.append(slack)
    assert len(seen)==36 and len(set(seen))==36 and set(seen)==set(sheets)
    assert (two,singles)==(16,4) and min(pair_slacks)==350
    assert sum(s['selectedLengthMm']>L/2 for s in sheets.values())==20
    assert used==109560 and leftovers==10440
    assert abs(area_kept-base['metrics']['retainedAreaMm2'])<1e-5
    summary=plan['summary']
    assert summary['installedSheetCount']==36
    assert summary['dedicatedSourceBlankCount']==36
    assert summary['plannedSourceBlankCount']==len(srcs)==20
    assert summary['plannedSourceRunningLengthMm']==20*L
    assert summary['plannedGrossAreaMm2']==20*L*G
    assert summary['selectedLengthSumMm']==used
    assert summary['unallocatedFullWidthEquivalentLengthMm']==leftovers
    assert abs(summary['plannedRemovedAreaMm2']-(20*L*G-area_kept))<1e-5
    assert summary['possibleSavingGrossAreaMm2']==16*L*G
    assert summary['possibleSavingBlanks']==16
    assert summary['lowerBoundLongPartsCount']==20
    assert summary['roofCoverAreaMm2']==base['metrics']['coverAreaMm2']
    assert summary['lapAreaMm2']==base['metrics']['lapAreaMm2']
    print('PASS: all 36 original immutable sheet polygons placed in exactly 20 planned full-width 6000 mm sources')
    print('PASS: 16 paired + 4 single; no rotations, mirror, new seams, overlap, missing IDs or source overrun')
    print('PASS: 20 strict >3000 mm lengths provide 1D lower bound; 20-source layout is an existence witness')
    print(f'PASS: source gross {20*L*G / 1e6:.3f} m2; polygon kept {area_kept/1e6:.9f} m2; modeled removal {(20*L*G-area_kept)/1e6:.9f} m2')
    print(f'PASS: min pair slack {min(pair_slacks)} mm; total full-width equivalent remainder {leftovers} mm')
    print('BOUNDARY: kerf, eave/edge machining, directionality, fastening and SKU not verified. NOT_FOR_ORDER.')
    return True

if __name__=='__main__':
    base=json.loads(BASE.read_text(encoding='utf-8'))
    plan=json.loads(PLAN.read_text(encoding='utf-8'))
    check(plan,base)
