#!/usr/bin/env python3
"""Independent S12 surface polygon oracle: uses explicit XYZ, not roofing JS."""
import math,json
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from pathlib import Path
BASE=Path(__file__).resolve().parent.parent/'oracle'
L,W,r,h,a,c,G,Q,STEP=12000,8000,3500,2800,2000,2400,1150,1100,10
V={'E0':(0,0,0),'E1':(L,0,0),'E2':(L,W,0),'E3':(0,W,0),'R0':(a,r,h),'R1':(L-c,r,h)}
faces=[('F1',['E0','E1','R1','R0'],('E0','E1')),('F2',['E1','E2','R1'],('E1','E2')),('F3',['E2','E3','R0','R1'],('E2','E3')),('F4',['E3','E0','R0'],('E3','E0'))]
allrows=[]; roof=[]
for id,verts,eave in faces:
 start,end=(V[x] for x in eave)
 axis=0 if start[0]!=end[0] else 1; ortho=1-axis
 direction=1 if end[axis]>start[axis] else -1
 interior=V[next(x for x in verts if V[x][ortho]!=start[ortho])]
 inward=1 if interior[ortho]>start[ortho] else -1
 run=abs(interior[ortho]-start[ortho]); rise=interior[2]-start[2]
 scale=math.hypot(run,rise)/run
 poly_plan=Polygon([((V[x][axis]-start[axis])*direction,(V[x][ortho]-start[ortho])*inward) for x in verts])
 assert poly_plan.is_valid and poly_plan.area>0
 width=abs(end[axis]-start[axis]); N=1 if width<=G else 1+math.ceil((width-G)/Q)
 used=Polygon(); rr=[]
 for i in range(N):
  u=i*Q
  cut=poly_plan.intersection(box(u,-1,u+G,run+1))
  assert cut.area>0 and not cut.is_empty
  adjusted=cut.difference(used)
  lap=cut.intersection(used)
  true_height=(cut.bounds[3]-cut.bounds[1])*scale
  selected=STEP*math.ceil((true_height-1e-10)/STEP)
  retained=cut.area*scale
  fresh=adjusted.area*scale
  lap_a=lap.area*scale
  gross=G*6000
  src=G*(6000-selected)
  finish=G*(selected-true_height)
  contour=G*true_height-retained
  removed=src+finish+contour
  assert min(src,finish,contour)>-1e-5
  assert abs(gross-retained-removed)<1e-5
  pts=[[round(px-u,10),round(py*scale,10)] for px,py in list(cut.exterior.coords)[:-1]]
  row={'id':f'{id}-{i+1:02d}','face':id,'eave':list(eave),'ordinal':i+1,'blankMm':[6000,G],'offsetAlongEaveMm':u,'requiredLengthMm':true_height,'selectedLengthMm':selected,'localKeptPolygonMm':pts,'retainedMm2':retained,'newCoverMm2':fresh,'sideLapMm2':lap_a,'sourceLengthRemovedMm2':src,'finishRemovedMm2':finish,'contourRemovedMm2':contour,'removedMm2':removed,'reusable':False}
  rr.append(row);allrows.append(row);used=unary_union([used,cut])
 assert abs(used.symmetric_difference(poly_plan).area)<1e-6
 roof.append({'face':id,'eave':list(eave),'faceVertices':verts,'chartOrigin':list(eave)[0], 'surfaceScale':scale,'planLocalPolygonMm':list(poly_plan.exterior.coords)[:-1], 'count':N,'coverMm2':poly_plan.area*scale,'retainedMm2':sum(x['retainedMm2'] for x in rr),'lapMm2':sum(x['sideLapMm2'] for x in rr),'removedMm2':sum(x['removedMm2'] for x in rr),'selectedRunningMm':sum(x['selectedLengthMm'] for x in rr)})
assert len(allrows)==38
result={'source':'INDEPENDENT_MAIN_SHAPELY_FROM_EXPLICIT_XYZ','assumptions':{'template':'S12','L':L,'W':W,'r':r,'h':h,'a':a,'c':c,'grossWidth':G,'workingWidth':Q,'stepLength':STEP,'stockLength':6000,'addEaveAndRidgeMm':0,'offcutReuseAllowed':False,'kerf':'UNKNOWN','orderExportAllowed':False},'verticesXYZmm':V,'faces':roof,'sheets':allrows,'totals':{'blankCount':len(allrows),'sourceRunningMm':6000*len(allrows),'grossAreaMm2':len(allrows)*6000*G,'roofAreaMm2':sum(x['coverMm2'] for x in roof),'retainedMm2':sum(x['retainedMm2'] for x in allrows),'sideLapMm2':sum(x['sideLapMm2'] for x in allrows),'removedMm2':sum(x['removedMm2'] for x in allrows),'selectedRunningMm':sum(x['selectedLengthMm'] for x in allrows),'sourceLengthRemovedMm2':sum(x['sourceLengthRemovedMm2'] for x in allrows),'finishRemovedMm2':sum(x['finishRemovedMm2'] for x in allrows),'contourRemovedMm2':sum(x['contourRemovedMm2'] for x in allrows)}}
assert abs(result['totals']['grossAreaMm2']-result['totals']['retainedMm2']-result['totals']['removedMm2'])<1e-5
assert abs(result['totals']['retainedMm2']-result['totals']['sideLapMm2']-result['totals']['roofAreaMm2'])<1e-5
assert (BASE/'S12_MAIN_ORACLE.json').exists(), 'Missing the reference oracle'
existing=json.loads((BASE/'S12_MAIN_ORACLE.json').read_text())

result=json.loads(json.dumps(result))
assert existing == result, 'Reference oracle does not match independent recomputation from XYZ'
print('MAIN_INDEPENDENT_S12',result['totals'])
for z in result['faces']:print(z['face'],z['eave'],z['count'],round(z['coverMm2']/1e6,9),round(z['retainedMm2']/1e6,9),round(z['lapMm2']/1e6,9))
