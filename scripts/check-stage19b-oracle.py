"""Independent polygon reconstruction of the actual new local partition."""
import json,math,sys
from pathlib import Path
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
OUT=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'verification/stage19b'
s=json.loads((OUT/'S20-M1-snapshot.json').read_text('utf-8'));p=json.loads((OUT/'S20-M1-physical.json').read_text('utf-8'))
ids=[];max_delta=0;faces=[];retained=gross=removed=0
for d in s['drawings']:
    # Rebuild the true plane from XYZ, not coverPolygon/cut_contour.
    v=s['geometryInput']['model']['vertices'];a,b=[v[k] for k in d['eave']];axis=0 if a[0]!=b[0] else 1;other=1-axis;direction=1 if b[axis]>a[axis] else -1
    c=next(v[k] for k in d['vertexIds'] if v[k][other]!=a[other]);inward=1 if c[other]>a[other] else -1;scale=math.hypot(c[other]-a[other],c[2]-a[2])/abs(c[other]-a[other])
    face=Polygon([((v[k][axis]-a[axis])*direction,(v[k][other]-a[other])*inward*scale) for k in d['vertexIds']]);fills=[]
    for r in [r for r in p['rows'] if r['faceId']==d['faceId']]:
        ids.append(r['sheetID']);u=r['origin']['u'];B=box(0,0,r['widthMm'],r['lengthMm']);K=Polygon(r['keptPolygon']);R=[Polygon(q['polygon']) for q in r['removed']];ids.extend(q['id'] for q in r['removed'])
        assert K.is_valid and all(q.is_valid and q.area>0 for q in R)
        assert B.symmetric_difference(unary_union([K,*R])).area<1e-4
        parts=[K,*R]
        for i,x in enumerate(parts):
            assert x.difference(B).area<1e-4
            for y in parts[:i]:assert x.intersection(y).area<1e-4
        global_kept=Polygon([(x+u,y) for x,y in r['keptPolygon']]);expected=face.intersection(box(u,0,u+r['widthMm'],r['lengthMm']));delta=expected.symmetric_difference(global_kept).area;max_delta=max(delta,max_delta);assert delta<1e-4
        assert abs(K.area-r['retainedAreaMm2'])<1e-4
        assert abs(sum(q.area for q in R)-r['removedAreaMm2'])<1e-4
        assert abs(sum(Polygon(q).area for q in r['overlapPolygons'])-r['sideLapAreaMm2'])<1e-4
        retained+=K.area;gross+=B.area;removed+=sum(q.area for q in R);fills.append(global_kept)
    delta=face.symmetric_difference(unary_union(fills)).area;max_delta=max(max_delta,delta);assert delta<1e-4;faces.append({'id':d['faceId'],'sheets':len(fills),'symmetricDifferenceMm2':delta})
assert len(ids)==len(set(ids));assert abs(gross-retained-removed)<1e-4
result={'status':'PASS','sheets':len(p['rows']),'uniquePhysicalIds':len(ids),'grossAreaM2':gross/1e6,'retainedAreaM2':retained/1e6,'removedAreaM2':removed/1e6,'maxSymmetricDifferenceMm2':max_delta,'faces':faces,'kerf':'UNKNOWN','orderExportAllowed':False}
(OUT/'oracle.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2))
