"""Independent XYZ + exact Q(sqrt(d)) polygon partition audit, no JS helpers."""
from pathlib import Path
from fractions import Fraction as F
from math import isqrt, sqrt
from itertools import combinations
import json,csv
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage18a'
s=json.loads((OUT/'browser/snapshot.json').read_text('utf-8'))
ref=json.loads((OUT/'kit/Stage18_Main_DesignKit/data/S11_independent_geometry.json').read_text('utf-8'))

def field(d):
    d=F(d); sn,sd=isqrt(d.numerator),isqrt(d.denominator)
    rational=F(sn,sd) if sn*sn==d.numerator and sd*sd==d.denominator else None
    class E:
        def __init__(self,a=0,b=0):
            self.a,self.b=F(a),F(b)
            if rational is not None: self.a+=self.b*rational; self.b=F(0)
        def __add__(x,y):
            y=y if isinstance(y,E) else E(y);return E(x.a+y.a,x.b+y.b)
        __radd__=__add__
        def __neg__(x):return E(-x.a,-x.b)
        def __sub__(x,y):return x+-y if isinstance(y,E) else x+E(-y)
        def __rsub__(x,y):return E(y)+-x
        def __mul__(x,y):
            y=y if isinstance(y,E) else E(y);return E(x.a*y.a+x.b*y.b*d,x.a*y.b+x.b*y.a)
        __rmul__=__mul__
        def __truediv__(x,y):
            y=y if isinstance(y,E) else E(y);den=y.a*y.a-y.b*y.b*d
            return x*E(y.a/den,-y.b/den)
        def sign(x):
            a,b=x.a,x.b
            if not b:return (a>0)-(a<0)
            if not a:return (b>0)-(b<0)
            if (a>0)==(b>0):return 1 if a>0 else -1
            delta=a*a-b*b*d;return ((delta>0)-(delta<0))*(1 if a>0 else -1)
        def __eq__(x,y):return (x-y).sign()==0
        def __lt__(x,y):return (x-y).sign()<0
        def __le__(x,y):return (x-y).sign()<=0
        def __gt__(x,y):return (x-y).sign()>0
        def __ge__(x,y):return (x-y).sign()>=0
        def __abs__(x):return -x if x.sign()<0 else x
        def value(x):return float(x.a)+float(x.b)*sqrt(float(d))
        def exact(x):return str(x.a) if not x.b else f'{x.a} + ({x.b})*sqrt({d})'
    return E

def area(p):return abs(sum((a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]+p[:1])),0))/2 if p else 0
def cross(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def clip(p,a,b):
    out=[]
    for c,t in zip(p,p[1:]+p[:1]):
        ca,ta=cross(a,b,c),cross(a,b,t)
        if ca>=0:out.append(c)
        if (ca>=0)!=(ta>=0):
            k=ca/(ca-ta);out.append(tuple(c[i]+k*(t[i]-c[i]) for i in range(2)))
    return out
def intersect(p,k):
    for a,b in zip(k,k[1:]+k[:1]):p=clip(p,a,b)
    return p
def near(a,b):assert abs(a-b)<max(1e-6,abs(b)*1e-11),(a,b)
def band(p,a,b,E):return clip(clip(p,(E(a),E(1)),(E(a),E(0))),(E(b),E(0)),(E(b),E(1)))
def q(x):return F(int(x['n']),int(x['d']))
rows=[];faces=[];ids=[]
for fi,d in enumerate(s['drawings']):
    vertex=s['geometryInput']['model']['vertices'];face=s['geometryInput']['model']['faces'][fi]
    a,b=(vertex[id] for id in d['eave']);axis=0 if a[0]!=b[0] else 1;other=1-axis;direction=1 if b[axis]>a[axis] else -1
    top=next(vertex[id] for id in face if vertex[id][other]!=a[other]);inward=1 if top[other]>a[other] else -1
    run=abs(top[other]-a[other]);rise=top[2]-a[2];factor=F(run*run+rise*rise,run*run);E=field(factor)
    assert factor==q(d['vScaleSquared']);C=[(E((vertex[id][axis]-a[axis])*direction),E(0,(vertex[id][other]-a[other])*inward)) for id in face]
    count=0;freshArea=E(0);keptArea=E(0);lapArea=E(0);wasteArea=E(0);right=0
    for r in (r for r in s['schedule'] if r['faceId']==d['faceId']):
        G=r['widthMm'];u=r['origin']['u'];L=r['lengthMm'];count+=1
        K=band(C,u,u+G,E);local=[(x-u,y) for x,y in K];R=max(y for x,y in K)
        declared=[(E(q(p[0])),E(0,q(p[1]))) for p in r['installedFootprint']['polygonUw']]
        assert area(intersect(local,declared))==area(local)==area(declared)
        blank=[(E(0),E(0)),(E(G),E(0)),(E(G),E(6000)),(E(0),E(6000))]
        pieces=[]
        for o in r['offcuts']:
            if o['kind']=='CONTOUR_TRIM':p=[(E(q(t[0])),E(0,q(t[1]))) for t in o['polygonUw']]
            elif o['kind']=='SOURCE_LENGTH':p=[(E(0),E(L)),(E(G),E(L)),(E(G),E(6000)),(E(0),E(6000))]
            elif o['kind']=='FINISH_LENGTH':p=[(E(0),R),(E(G),R),(E(G),E(L)),(E(0),E(L))]
            else:raise AssertionError(o['kind'])
            assert len(p)==len(o['polygon']);assert area(p)>0
            for x,y in p:assert any(abs(x.value()-cx)<1e-7 and abs(y.value()-cy)<1e-7 for cx,cy in o['polygon'])
            near(area(p).value(),o['areaMm2']);pieces.append(p)
        regions=[local,*pieces]
        for p in regions:assert area(p)>0 and area(intersect(p,blank))==area(p)
        for p,t in combinations(regions,2):assert area(intersect(p,t))==0,(r['id'],'overlap')
        assert sum((area(p) for p in regions),E(0))==E(6000*G),(r['id'],'gap')
        fresh=band(K,right,u+G,E);kept=area(local);new=area(fresh);lap=kept-new
        freshArea+=new;keptArea+=kept;lapArea+=lap;waste=E(6000*G)-kept;wasteArea+=waste;right=u+G
        near(kept.value(),r['retainedAreaMm2']);near(lap.value(),r['lapAreaMm2']);near(waste.value(),r['removedAreaMm2'])
        expected=next(t for t in ref['faces'][d['faceId']]['sheets'] if t['id']==r['id'])
        for key,value in [('keepAreaMm2',kept),('lapAreaMm2',lap),('wasteAreaMm2',waste)]:near(expected[key],value.value())
        assert L==expected['selectedLengthMm'];near(R.value(),r['requiredLengthMm'])
        for (x,y),(px,py) in zip(r['installedFootprint']['polygon'],r['planPolygon']):
            uv=[(px-a[0])*direction,(py-a[1])*direction] # choose physical eave axis below
            near((([px,py][axis]-a[axis])*direction),u+x);near(([px,py][other]-a[other])*inward,y/sqrt(float(factor)))
        ids += [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[o['id'] for o in r['cutOperations']]]
        rows.append({'faceID':d['faceId'],'sheetID':r['id'],'eave':d['eave'],'sourceBlankID':r['sourceBlank']['id'],'sourceLengthMm':6000,'grossWidthMm':G,'selectedLengthMm':L,'retainedMm2':kept.value(),'lapMm2':lap.value(),'removedMm2':waste.value(),'retainedExact':kept.exact(),'lapExact':lap.exact(),'removedExact':waste.exact(),'partitionExact':True,'interiorsDisjointExact':True,'offcutIDs':[o['id'] for o in r['offcuts']],'cutIDs':[o['id'] for o in r['cutOperations']]})
    assert freshArea==area(C) and keptArea==freshArea+lapArea
    faces.append({'faceId':d['faceId'],'count':count,'sourceLengthMm':count*6000,'grossAreaMm2':count*6000*G,'retainedMm2':keptArea.value(),'coverMm2':freshArea.value(),'lapMm2':lapArea.value(),'removedMm2':wasteArea.value(),'eave':d['eave']})
assert len(ids)==len(set(ids)) and len(rows)==38
report={'status':'PASS','method':'Independent Python exact quadratic-field polygon intersection/partition from XYZ; Main per-source oracle comparison; inverse chart orientation check','sources':rows,'faces':faces,'uniqueIDs':len(ids)}
(OUT/'independent-oracle.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
with (OUT/'all-38-sources.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
print('PASS exact polygon partition/disjointness/union and Main oracle for all 38 sources;',len(ids),'unique IDs')
