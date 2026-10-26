#!/usr/bin/env python3
"""Independent read-only physical-polygon checker for an unmanufactured 20-source design.
Usage: python source/check_planned_allocation.py [--mutations] [--output <path>]
No application import, no changes to production, no factory approval implied.
"""
import argparse, copy, json, math
from pathlib import Path
from shapely.geometry import Polygon, box
from shapely.affinity import translate
from shapely.ops import unary_union

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'oracle/HAPPY_S13_10000_8000_3000.json'
PLAN=ROOT/'oracle/PLANNED_20_SOURCES_P13.json'
EPS=1e-5 # mm², polygon serialization numerical check, NOT cutting tolerance

def require(cond, reason):
    if not cond: raise AssertionError(reason)

def pieces_of(g):
    if g.is_empty: return []
    if g.geom_type=='Polygon': arr=[g]
    elif g.geom_type=='MultiPolygon': arr=list(g.geoms)
    elif g.geom_type=='GeometryCollection': arr=[p for p in g.geoms if p.geom_type=='Polygon']
    else: raise AssertionError('unexpected polygon type '+g.geom_type)
    return [p for p in arr if p.area>EPS]

def coords(poly):
    return [[float(x),float(y)] for x,y in list(poly.exterior.coords)[:-1]]

def check(base,plan):
    require(base['wholeRoofStockValid'], 'base roof stock is invalid')
    cap=plan['capability']
    require(cap['mode']=='PLANNED_MULTI_PIECE_FULL_WIDTH', 'unsupported plan')
    for flag in ['reuseOfDiagonalOffcuts','changeToRoofLayout','newEndLapsOnRoof','flipOrRotate','orderExportAllowed']:
        require(cap[flag] is False,'forbidden capability '+flag)
    require(cap['sameFaceOnly'] is True and cap['kerfMm'] is None, 'factory assumptions changed')
    require('NOT_IMPLEMENTED' in plan['classification'], 'incorrect authority classification')
    length=base['profile']['sourceLengthMm']; gross=base['profile']['G']; work=base['profile']['working']
    require((length,gross,work)==(6000,1150,1100),'wrong source or width')
    sheets=base['sheets']; byid={s['sheetId']:s for s in sheets}
    require(len(sheets)==len(byid)==36,'original sheets not unique')
    require(len(plan['sources'])==20,'unexpected source count')
    ids=[]; area_kept=0; area_slot_trim=0; area_tail=0; used_length=0
    pairs=0; singles=0; slacks=[]; results=[]
    long_count=sum(s['selectedLengthMm']>length/2 for s in sheets)
    require(long_count==20,'lower-bound premise changed')
    for index,src in enumerate(plan['sources'],1):
        source_id=f'P13-SRC-{index:02d}'
        require(src['plannedSourceId']==source_id,'source ordering/ID corrupted')
        require(src['nominalSourceLengthMm']==length and src['grossWidthMm']==gross, 'wrong stock dimensions')
        require(src['kerfAndFactoryRulesVerified'] is False,'fabricated factory approval')
        group=src['pieces'];require(len(group) in (1,2),'must be one or two pieces only')
        if len(group)==2: pairs+=1
        else: singles+=1
        blank=box(0,0,gross,length); at=0; kept=[]; trim=[];piece_rows=[]
        for n,entry in enumerate(group,1):
            sid=entry['sheetId']; require(sid in byid,'unknown sheet ID')
            ids.append(sid); s=byid[sid]
            require(src['faceId']==s['faceId'],'cross-face source allocation blocked')
            mm=s['selectedLengthMm'];require(mm==entry['selectedLengthMm'] and mm>0,'stale length allocation')
            require(int(mm)==mm,'length step unexpectedly fractional')
            require(entry['sourceStartMm']==at and entry['sourceEndMm']==at+mm,'invalid slot/endpoints')
            xf=entry['localToSource'];require(xf=={'xOffsetMm':0,'yOffsetMm':at,'rotateDeg':0,'mirrorX':False,'mirrorY':False},'rotation/mirror/phase prohibited')
            original=Polygon(s['retainedLocalPolygon'])
            require(original.is_valid and original.area>0,'source polygon invalid')
            require(abs(original.area-s['retainedAreaMm2'])<=EPS,'polygon altered against original oracle')
            require(original.difference(box(0,0,gross,mm)).area<=EPS,'original kept not in full-width slot')
            shifted=translate(original, yoff=at)
            require(shifted.difference(blank).area<=EPS,'sheet outside source')
            region=box(0,at,gross,at+mm)
            offparts=pieces_of(region.difference(shifted))
            require(abs(sum(x.area for x in offparts)+shifted.area-region.area)<=EPS,'slot not partitioned')
            kept.append(shifted);trim.extend(offparts)
            piece_rows.append({'sheetId':sid,'slotIndex':n,'sourceStartMm':at,'sourceEndMm':at+mm,'retainedAreaMm2':shifted.area,'retainedPolygon':coords(shifted),'slotRemovedRegions':[{'regionId':f'{source_id}-SLOT{n}-R{k:02d}','areaMm2':p.area,'polygon':coords(p)} for k,p in enumerate(offparts,1)],'newCutEndStatus':'UNVERIFIED_NEW_EAVE_EDGE' if n>1 else 'SOURCE_END_ASSUMPTION_UNVERIFIED'})
            at+=mm
        require(at<=length,'source overrun')
        require(src['cutLengthSumMm']==at and src['unusedFullWidthEquivalentLengthMm']==length-at,'wrong source tail')
        if len(group)==2:
            slacks.append(length-at)
            require(src['nominalMinimumJointKerfSlackMm']==length-at,'kerf slack metadata wrong')
        else: require(src['nominalMinimumJointKerfSlackMm'] is None,'single cannot have pair kerf slack')
        for a in kept:
            for b in kept:
                if a is not b: require(a.intersection(b).area<=EPS,'overlapping installed polygons')
        tail=box(0,at,gross,length) if at<length else Polygon()
        allparts=kept+trim+([tail] if tail.area>EPS else [])
        for i in range(len(allparts)):
            for j in range(i+1,len(allparts)):
                require(allparts[i].intersection(allparts[j]).area<=EPS,'regions overlap')
        union=unary_union(allparts)
        require(blank.symmetric_difference(union).area<=EPS,'blank has uncovered hole or overflow')
        keeparea=sum(p.area for p in kept); trimarea=sum(p.area for p in trim)
        require(abs(keeparea-src['retainedAreaMm2'])<=EPS,'wrong retained area')
        require(abs(blank.area-keeparea-src['unallocatedAreaMm2'])<=EPS,'wrong removed area')
        require(abs(keeparea+trimarea+tail.area-length*gross)<=EPS,'gross != kept + slot trims + tail')
        used_length+=at;area_kept+=keeparea;area_slot_trim+=trimarea;area_tail+=tail.area
        results.append({'plannedSourceId':source_id,'faceId':src['faceId'],'sourceRectMm':{'length':length,'grossWidth':gross},'sheetIds':[p['sheetId'] for p in piece_rows],'cutLengthSumMm':at,'fullWidthTailLengthMm':length-at,'nominalGrossAreaMm2':blank.area,'retainedAreaMm2':keeparea,'slotContourRemovalMm2':trimarea,'tailAreaMm2':tail.area,'fullWidthTailPolygon':coords(tail) if tail.area>EPS else [],'pieces':piece_rows,'factoryApproval':'UNKNOWN','orderExportAllowed':False})
    require(set(ids)==set(byid) and len(ids)==36 and len(set(ids))==36,'missing or duplicate sheet allocations')
    require((pairs,singles)==(16,4) and min(slacks)==350,'allocation witness changed')
    require(used_length==109560,'selected-length sum regression')
    require(abs(area_kept-base['metrics']['retainedAreaMm2'])<=EPS,'kept area unlike original roof')
    require(abs(area_kept+area_slot_trim+area_tail -20*gross*length)<=EPS,'whole purchasing balance invalid')
    require(abs(area_kept-base['metrics']['coverAreaMm2']-base['metrics']['lapAreaMm2'])<=EPS,'roof/lap changed')
    require(sum(r['fullWidthTailLengthMm'] for r in results)==10440,'free length wrong')
    require(len(results)>=long_count, '20-source mathematical lower bound broken')
    return {'status':'MATH_GEOMETRY_ONLY_NOT_MANUFACTURE_READY','blankCount':20,'sheetCount':36,'longSheetCount':long_count,'longSheetThresholdMm':3000,'pairedCount':pairs,'singleCount':singles,'minimumPairedSlackMm':min(slacks),'purchasingRunningLengthMm':120000,'grossOrderAreaMm2':138000000,'retainedAreaMm2':area_kept,'slotContourRemovalAreaMm2':area_slot_trim,'tailAreaMm2':area_tail,'totalRemovedAreaMm2':area_slot_trim+area_tail,'unallocatedFullWidthEquivalentLengthMm':10440,'roofCoverAreaMm2':base['metrics']['coverAreaMm2'],'sideLapAreaMm2':base['metrics']['lapAreaMm2'],'offcutReuseAllowed':False,'cutKerfVerified':False,'factoryApproval':'UNKNOWN','orderExportAllowed':False,'sources':results}

def negatives(base,plan):
    variants=[]
    def test(name, fn):
        b=copy.deepcopy(base);p=copy.deepcopy(plan);fn(b,p)
        try:check(b,p)
        except AssertionError as e: variants.append((name,str(e)));return
        raise AssertionError('negative mutation incorrectly passed: '+name)
    test('duplicate sheet', lambda b,p:p['sources'][0]['pieces'][1].update(sheetId=p['sources'][0]['pieces'][0]['sheetId']))
    test('rotate 180 degrees', lambda b,p:p['sources'][0]['pieces'][1]['localToSource'].update(rotateDeg=180))
    test('mirror', lambda b,p:p['sources'][0]['pieces'][1]['localToSource'].update(mirrorX=True))
    test('overflow source', lambda b,p:p['sources'][0]['pieces'][1].update(selectedLengthMm=1700,sourceEndMm=6700))
    test('cross-face', lambda b,p:p['sources'][0].update(faceId='F4'))
    test('gross width as working', lambda b,p:p['sources'][0].update(grossWidthMm=1100))
    test('stale selected length', lambda b,p:p['sources'][0]['pieces'][0].update(selectedLengthMm=4990))
    test('new seam allowed', lambda b,p:p['capability'].update(newEndLapsOnRoof=True))
    test('offcut reuse silently enabled', lambda b,p:p['capability'].update(reuseOfDiagonalOffcuts=True))
    test('order promised', lambda b,p:p['capability'].update(orderExportAllowed=True))
    test('factory approval invented', lambda b,p:p['sources'][0].update(kerfAndFactoryRulesVerified=True))
    test('polygon mutated', lambda b,p:b['sheets'][4]['retainedLocalPolygon'][0].__setitem__(0,1))
    return variants

if __name__=='__main__':
    cli=argparse.ArgumentParser();cli.add_argument('--mutations',action='store_true');cli.add_argument('--output');args=cli.parse_args()
    base=json.loads(BASE.read_text());plan=json.loads(PLAN.read_text());ans=check(base,plan)
    print('PASS: 36/36 unique installed polygons; 20/20 nominal source region partitions; 16 pair + 4 single; exact fixed-grid lower bound=20')
    print('PASS: source gross=138 m²; roof retained=%.9f m²; removed=%.9f m²'% (ans['retainedAreaMm2']/1e6,ans['totalRemovedAreaMm2']/1e6))
    print('PASS: pair min free nominal length=350 mm, all free full-width equivalent=10440 mm; NOT a kerf allowance')
    if args.mutations:
        v=negatives(base,plan)
        print('PASS: %d/%d deliberate corruptions rejected'%(len(v),len(v)))
        for n,why in v:print('  REJECT',n,':',why)
    if args.output:Path(args.output).write_text(json.dumps(ans,ensure_ascii=False,indent=2),encoding='utf-8')
