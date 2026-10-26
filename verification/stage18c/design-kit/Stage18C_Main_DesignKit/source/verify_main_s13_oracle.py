#!/usr/bin/env python3
"""Independent S13 per-sheet oracle; model from supplied XYZ, not product code.
Install requirement: shapely >=2.0 for source-polygon partition proof.
All policy constraints describe a synthetic nominal DRAFT, not SKU approval.
"""
import argparse, json, math, csv
from fractions import Fraction as F
from pathlib import Path
from shapely.geometry import Polygon, box
from shapely.affinity import translate
from shapely.ops import unary_union

G=1150; WSTEP=1100; SOURCE=6000; STEP=10

def ceilgrid_squared(sq, step=10):
    sq=F(sq)
    denom = sq.denominator*step*step
    numer = sq.numerator
    hi=1
    while hi*hi*denom<numer:hi*=2
    lo=0
    while lo<hi:
        mid=(lo+hi)//2
        if mid*mid*denom>=numer:hi=mid
        else:lo=mid+1
    return lo*step

def compute(L=10000,W=8000,h=3000, capture_polygons=True):
    if any(not isinstance(n,int) or n<=0 for n in (L,W,h)):
        raise ValueError('positive integer millimetres only')
    # Vertex A=(L/2,W/2,h); both directions are physical, not screen axes.
    # True perpendicular heights are sqrt((opposite horizontal run)^2+h^2).
    faces=[]; rows=[]; metrics=dict(blankCount=0,runningLengthMm=0,grossAreaMm2=0,roofAreaMm2=0,coverAreaMm2=0,retainedAreaMm2=0,lapAreaMm2=0,removedAreaMm2=0,sourceLengthOffcutAreaMm2=0,finishingLengthOffcutAreaMm2=0,geometricCutAreaMm2=0,selectedRunningLengthMm=0)
    for fi,(B,run) in enumerate(((L,W/2),(W,L/2),(L,W/2),(W,L/2)),start=1):
        B=int(B);run=F(L if fi%2==0 else W,2)
        H2=run*run+F(h*h)
        H=math.sqrt(float(H2))
        contour=Polygon([(0,0),(B,0),(B/2,H)])
        N=1 if B<=G else 1+math.ceil((B-G)/WSTEP)
        FID=f'F{fi}'
        previous=None; count=0
        fm={k:0 for k in metrics}
        face_rows=[]
        for i in range(N):
            a=i*WSTEP;b=min(B,a+G)
            original=contour.intersection(box(a,-1,a+G,H+1))
            assert original.area>0 and original.geom_type=='Polygon',(FID,i,original)
            # Independent exact rational upper-envelope for triangular surface:
            candidates=[F(a),F(b)]
            if F(B,2)>=a and F(B,2)<=b:candidates.append(F(B,2))
            apex_reach=max(min(F(2)*u/F(B),F(2)*(F(B)-u)/F(B)) for u in candidates)
            R2=H2*apex_reach*apex_reach
            R=math.sqrt(float(R2));selected=ceilgrid_squared(R2,STEP)
            lap=original.intersection(previous).area if previous is not None else 0.0
            new=original.area-lap
            kept=translate(original,xoff=-a)
            blank=box(0,0,G,SOURCE)
            if selected<=SOURCE:
                removed_geo=blank.difference(kept)
                # Valid physical source: area difference proves blank partition.
                assert abs(kept.area+removed_geo.area-blank.area)<1e-6
                assert removed_geo.intersection(kept).area<1e-8
                removedArea=removed_geo.area
            else:
                # INVALID stock candidate: NO physical ledger exists for this sheet.
                # The purely algebraic difference is NOT a physical offcut.
                removedArea=G*SOURCE-kept.area
            src=G*(SOURCE-selected)
            finish=G*(selected-R)
            contourWaste=G*R-kept.area
            if selected<=SOURCE:
                assert src>=0 and finish>=-1e-9 and contourWaste>=-1e-7, (FID,i,R,selected)
                assert abs(src+finish+contourWaste-removedArea)<1e-6
            rid=f'{FID}-{i+1:02d}'
            row={"sheetId":rid,"faceId":FID,"sequence":i+1,"uLeftMm":a,"uRightMm":a+G,"cutWidthWithinRoofMm":b-a,"requiredLengthSquaredMm2":{"n":str(R2.numerator),"d":str(R2.denominator)},"requiredLengthMm":R,"selectedLengthMm":selected,"retainedAreaMm2":original.area,"newCoverAreaMm2":new,"sideLapAreaMm2":lap,"removedAreaMm2":removedArea,"sourceLengthOffcutAreaMm2":src,"finishingLengthOffcutAreaMm2":finish,"geometricCutAreaMm2":contourWaste,"sourceBlankId":rid+'-B6000',"narrowEdgeRisk": (new>0 and new<100000),"stockPossibleForThisSheet":selected<=SOURCE}
            if capture_polygons:
                poly=list(kept.exterior.coords)[:-1]
                row['retainedLocalPolygon']=[[float(x),float(y)] for x,y in poly]
            rows.append(row);face_rows.append(row)
            for k,v in (("blankCount",1),( "runningLengthMm",SOURCE),( "grossAreaMm2",G*SOURCE),( "retainedAreaMm2",original.area),( "lapAreaMm2",lap),( "removedAreaMm2",removed_geo.area),("sourceLengthOffcutAreaMm2",src),("finishingLengthOffcutAreaMm2",finish),("geometricCutAreaMm2",contourWaste),("selectedRunningLengthMm",selected)):
                fm[k]+=v;metrics[k]+=v
            previous=unary_union([previous,original]) if previous is not None else original
            count+=1
        assert abs(previous.symmetric_difference(contour).area)<1e-6
        area=contour.area
        fm['roofAreaMm2']=fm['coverAreaMm2']=area
        metrics['roofAreaMm2']+=area;metrics['coverAreaMm2']+=area
        assert abs(fm['retainedAreaMm2']-fm['lapAreaMm2']-area)<1e-6
        faces.append({"faceId":FID,"name":('Передний','Правый','Задний','Левый')[fi-1],"eave":[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']][fi-1],"vertexIds":[['E0','E1','A'],['E1','E2','A'],['E2','E3','A'],['E3','E0','A']][fi-1],"baseMm":B,"projectedRunMm":float(run),"trueHeightMm":H,"trueHeightSquaredMm2":{"n":str(H2.numerator),"d":str(H2.denominator)},"apexLocalUMm":B/2,"sheetCount":count,"metrics":fm})
    assert metrics['blankCount']==sum(f['sheetCount'] for f in faces)
    if all(r['stockPossibleForThisSheet'] for r in rows):
        assert abs(metrics['grossAreaMm2']-metrics['retainedAreaMm2']-metrics['removedAreaMm2'])<2e-5
        assert abs(metrics['retainedAreaMm2']-metrics['coverAreaMm2']-metrics['lapAreaMm2'])<2e-5
    result={'schema':'STAGE18C_MAIN_S13_INDEPENDENT_ORACLE_V1','classification':'TEST_ONLY_DRAFT / NOT_FOR_ORDER','invalidStockLedgerWarning':'If wholeRoofStockValid=false, source/removal ledger values are algebraic only, NOT physical pieces or a purchasable schedule.','geometry':{'L':L,'W':W,'h':h,'vertices':{'E0':[0,0,0],'E1':[L,0,0],'E2':[L,W,0],'E3':[0,W,0],'A':[L/2,W/2,h]},'ridgeEdges':[],'hipEdges':[['E0','A'],['E1','A'],['E2','A'],['E3','A']]},'profile':{'material':'PROFILED_SHEET','G':G,'working':WSTEP,'stepMm':STEP,'sourceLengthMm':SOURCE,'offcutReuseAllowed':False,'orderExportAllowed':False},'metrics':metrics,'faces':faces,'sheets':rows,'wholeRoofStockValid':all(r['stockPossibleForThisSheet'] for r in rows)}
    return result

def verify_current_snapshot(oracle,runtime_path):
    js=json.loads(Path(runtime_path).read_text())
    assert js['input']['template']=='S13'
    assert js['metrics']['blankCount']==oracle['metrics']['blankCount']
    for key in ('coverAreaMm2','retainedAreaMm2','lapAreaMm2'):
        a,b=js['metrics'][key],oracle['metrics'][key]
        assert abs(a-b)<0.0001,(key,a,b)
    actual={r['id']:r for r in js['schedule']}
    assert set(actual)==set(r['sheetId'] for r in oracle['sheets'])
    for exp in oracle['sheets']:
        row=actual[exp['sheetId']]
        assert row['lengthMm']==exp['selectedLengthMm'],(row['id'],'selected',row['lengthMm'],exp['selectedLengthMm'])
        assert row['requiredLengthSquaredMm2']==exp['requiredLengthSquaredMm2'],(row['id'],'squared')
        for k,kk in [('retainedAreaMm2','retainedAreaMm2'),('lapAreaMm2','sideLapAreaMm2')]:
            assert abs(row[k]-exp[kk])<0.00001,(row['id'],k,row[k],exp[kk])
    print('INDEPENDENT_PER_SHEET_BASE_COMPARISON PASS:',len(actual),'sheets')

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--runtime-snapshot',default='')
    p.add_argument('--out-dir',default='')
    a=p.parse_args()
    happy=compute(10000,8000,3000)
    negative=compute(12000,8000,3000,False)
    edge_lo=compute(9950,8000,3000,False)
    edge_hi=compute(9951,8000,3000,False)
    height_lo=compute(10000,8000,3316,False)
    height_hi=compute(10000,8000,3317,False)
    cases={'HAPPY_S13_10000_8000_3000':happy,'ORIGINAL_S13_12000_8000_3000_MUST_REJECT':negative,
        'EDGE_9950':edge_lo,'EDGE_9951':edge_hi,'HEIGHT_3316':height_lo,'HEIGHT_3317':height_hi}
    assert happy['wholeRoofStockValid'] and happy['metrics']['blankCount']==36
    assert not negative['wholeRoofStockValid'] and negative['metrics']['blankCount']==38
    assert edge_lo['metrics']['blankCount']==34 and edge_hi['metrics']['blankCount']==36
    assert height_lo['wholeRoofStockValid'] and not height_hi['wholeRoofStockValid']
    if a.runtime_snapshot:verify_current_snapshot(happy,a.runtime_snapshot)
    if a.out_dir:
        dest=Path(a.out_dir);dest.mkdir(parents=True,exist_ok=True)
        for key,result in cases.items():
            if key.startswith('HAPPY'):
                (dest/(key+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        with (dest/'36_SOURCE_SHEETS.csv').open('w',encoding='utf-8-sig',newline='') as f:
            columns=['sheetId','faceId','uLeftMm','uRightMm','requiredLengthMm','selectedLengthMm','retainedAreaMm2','sideLapAreaMm2','newCoverAreaMm2','removedAreaMm2','sourceLengthOffcutAreaMm2','finishingLengthOffcutAreaMm2','geometricCutAreaMm2','narrowEdgeRisk']
            wr=csv.DictWriter(f,fieldnames=columns);wr.writeheader();wr.writerows({k:r[k] for k in columns} for r in happy['sheets'])
        summary={'cases':{key:{'L':res['geometry']['L'],'W':res['geometry']['W'],'h':res['geometry']['h'],'blankCount':res['metrics']['blankCount'],'wholeRoofStockValid':res['wholeRoofStockValid'],'maxSelectedMm':max(s['selectedLengthMm'] for s in res['sheets']),'grossOrderAreaM2':res['metrics']['grossAreaMm2']/1e6} for key,res in cases.items()}}
        (dest/'EDGE_CASES.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
    for key,res in cases.items():print(key,'source',res['metrics']['blankCount'],'selectedMax',max(s['selectedLengthMm'] for s in res['sheets']),'allowed',res['wholeRoofStockValid'])
    print('HAPPY BALANCE m²:',{k:round(v/1e6,9) for k,v in happy['metrics'].items() if k.endswith('Mm2')})
    print('HAPPY per-source partitions PASS:',len(happy['sheets']))

if __name__=='__main__':main()
