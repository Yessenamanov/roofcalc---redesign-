"""Independent actual-runtime XYZ -> Shapely source/roof verification + mutations."""
from pathlib import Path
import importlib.util,json,math,copy,csv,sys
sys.dont_write_bytecode=True
from shapely.geometry import Polygon,box
from shapely.affinity import translate
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18e';EPS=2e-5
spec=importlib.util.spec_from_file_location('main_future',OUT/'design/source/verify_future_s20_stock.py');main=importlib.util.module_from_spec(spec);spec.loader.exec_module(main)
def near(a,b):assert abs(a-b)<EPS,(a,b)
def check(s):
 assert s['input']['template']=='S20' and len(s['drawings'])==len(s['faces'])==3
 assert s['orderExportAllowed'] is s['offcutReuseAllowed'] is False
 verts=s['geometryInput']['model']['vertices'];seen=set();rows=[];retained=removed=covered=lap=0
 for d in s['drawings']:
  a,b=[verts[k] for k in d['eave']];axis=0 if a[0]!=b[0] else 1;other=1-axis;direction=1 if b[axis]>a[axis] else -1
  top=next(verts[k] for k in d['vertexIds'] if verts[k][other]!=a[other]);run=abs(top[other]-a[other]);rise=top[2]-a[2];inward=1 if top[other]>a[other] else -1;scale=math.sqrt(run*run+rise*rise)/run
  face=Polygon([((verts[k][axis]-a[axis])*direction,(verts[k][other]-a[other])*inward*scale) for k in d['vertexIds']]);assert face.is_valid
  kept_global=[];G=int(s['input']['grossWidthMm']);W=int(s['input']['workingWidthMm'])
  for r in [r for r in s['schedule'] if r['faceId']==d['faceId']]:
   u=(r['sequence']-1)*W;want=face.intersection(box(u,0,u+G,1e6));local=translate(want,xoff=-u);actual=Polygon(r['installedFootprint']['polygon']);assert actual.is_valid;near(actual.symmetric_difference(local).area,0)
   expected_length=math.ceil(local.bounds[3]/10-1e-10)*10;assert r['lengthMm']==expected_length<=6000
   assert r['sourceBlank']['lengthMm']==6000 and r['sourceBlank']['widthMm']==G
   ids=[r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[c['id'] for c in r['cutOperations']]]
   assert all(i not in seen for i in ids) and len(ids)==len(set(ids));seen.update(ids)
   chunks=[Polygon(o['polygon']) for o in r['offcuts']];blank=box(0,0,G,6000)
   for o,p in zip(r['offcuts'],chunks):assert o['reusable'] is False and p.is_valid and p.area>0;near(o['areaMm2'],p.area)
   allparts=[actual,*chunks]
   for i,p in enumerate(allparts):
    near(p.difference(blank).area,0)
    for q in allparts[i+1:]:near(p.intersection(q).area,0)
   near(blank.symmetric_difference(unary_union(allparts)).area,0);near(r['retainedAreaMm2'],actual.area);near(r['removedAreaMm2'],sum(p.area for p in chunks));near(actual.area-r['newCoverAreaMm2'],r['lapAreaMm2'])
   kept_global.append(translate(actual,xoff=u));retained+=actual.area;removed+=sum(p.area for p in chunks);lap+=r['lapAreaMm2'];rows.append(dict(sheetId=r['id'],sourceId=r['sourceBlank']['id'],selectedLengthMm=r['lengthMm'],retainedAreaMm2=actual.area,removedAreaMm2=sum(p.area for p in chunks)))
  union=unary_union(kept_global);near(union.symmetric_difference(face).area,0);covered+=face.area
 near(covered,s['metrics']['coverAreaMm2']);near(retained-lap,covered);near(retained+removed,len(rows)*G*6000)
 return dict(sources=len(rows),physicalIds=len(seen),coverAreaMm2=covered,retainedAreaMm2=retained,removedAreaMm2=removed,sourceRows=rows)
results={}
for name in ['S20','H4472','C5196','ASYMMETRIC','THIN','WORK1150']:
 s=json.loads((OUT/(name+'-snapshot.json')).read_text('utf-8'));results[name]=check(s)
s=json.loads((OUT/'S20-snapshot.json').read_text('utf-8'));provided=main.check(s)
mutations={
 'missing sheet':lambda x:x['schedule'].pop(), 'fake F4':lambda x:x['drawings'].append(x['drawings'][0]),
 'duplicate source':lambda x:x['schedule'][0]['sourceBlank'].update(id=x['schedule'][1]['sourceBlank']['id']),
 'altered contour':lambda x:x['schedule'][0]['installedFootprint']['polygon'][0].__setitem__(0,1),
 'missing removal':lambda x:x['schedule'][0]['offcuts'].pop(), 'extra removal':lambda x:x['schedule'][0]['offcuts'].append(x['schedule'][0]['offcuts'][0]),
 'wrong width':lambda x:x['schedule'][0]['sourceBlank'].update(widthMm=1100), 'wrong source length':lambda x:x['schedule'][0]['sourceBlank'].update(lengthMm=6100),
 'stale selected length':lambda x:x['schedule'][0].update(lengthMm=4990), 'wrong ridge':lambda x:x['edges'][0].update(kind='RIDGE'),
 'reusable':lambda x:x['schedule'][0]['offcuts'][0].update(reusable=True), 'order enabled':lambda x:x.update(orderExportAllowed=True),
}
reject=[]
for name,fn in mutations.items():
 bad=copy.deepcopy(s);fn(bad)
 try:main.check(bad)
 except (AssertionError,ValueError,KeyError):reject.append(name)
 else:raise AssertionError('oracle accepted '+name)
result=dict(status='PASS',independentXYZCases=results,providedMainChecker=provided,negativeRuntimeSnapshotsRejected=reject,productionVerified=False)
(OUT/'oracle.json').write_text(json.dumps(result,indent=2)+'\n')
with (OUT/'source-balances.csv').open('w',newline='',encoding='utf-8') as f:
 w=csv.DictWriter(f,fieldnames=list(results['S20']['sourceRows'][0]));w.writeheader();w.writerows(results['S20']['sourceRows'])
print('PASS: six independent XYZ cases, Main runtime oracle and 12/12 damaged source snapshots rejected; nominal',provided)
