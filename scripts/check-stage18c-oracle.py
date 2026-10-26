"""Independent Stage18C QA. Exact quadratic-field clipping from primary XYZ.
No runtime helpers, no external packages, no user data. The general exact-field
arithmetic was already used in Stage18A; all S13 expectations below are derived
independently here and compared with the unchanged Main DesignKit oracle.
Shapely is unavailable locally; this supplies equivalent exact partition proof.
"""
from pathlib import Path
from fractions import Fraction as F
from math import isqrt,sqrt
from itertools import combinations
import json,csv,copy
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'verification/stage18c'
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
def pointset(a,b):
    assert len(a)==len(b),(a,b)
    for x,y in a:assert any(abs(x-px)<1e-7 and abs(y-py)<1e-7 for px,py in b),(a,b)
def selected(square,step=10):
    # Integer binary search over exact squared length, no floating sqrt/epsilon.
    lo,hi=0,1
    while F((hi*step)**2)<square:hi*=2
    while lo<hi:
        m=(lo+hi)//2
        if F((m*step)**2)>=square:hi=m
        else:lo=m+1
    return lo*step
def clean(p):
    out=[]
    for v in p:
        if not out or v!=out[-1]:out.append(v)
    if len(out)>1 and out[0]==out[-1]:out.pop()
    return out

REF=json.loads((OUT/'design-kit/Stage18C_Main_DesignKit/oracle/HAPPY_S13_10000_8000_3000.json').read_text('utf-8'))
def audit(s,main=False):
    assert s['input']['template']=='S13' and s['supply']['adapter']=='S13_POLYGON_STOCK_18C'
    assert s['orderExportAllowed'] is False and s['offcutReuseAllowed'] is False
    assert s['status']=='DRAFT' and s['factoryStatus']=='UNVERIFIED_PROFILE'
    L,W,h=[int(s['input']['params'][key]) for key in ['L','W','h']]
    vertex={'E0':[0,0,0],'E1':[L,0,0],'E2':[L,W,0],'E3':[0,W,0],'A':[L/2,W/2,h]}
    eaves=[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']]
    assert s['geometryInput']['model']['vertices']==vertex
    assert s['geometryInput']['model']['faces']==[[*eave,'A'] for eave in eaves]
    assert len(s['edges'])==8 and sum(e['kind']=='HIP' for e in s['edges'])==4 and sum(e['kind']=='EXTERIOR' for e in s['edges'])==4
    assert not any(e['kind']=='RIDGE' for e in s['edges'])
    G=int(s['input']['grossWidthMm']);WORK=int(s['input']['workingWidthMm'])
    rows=[];faces=[];ids=[];total={k:0.0 for k in ['retainedAreaMm2','coverAreaMm2','lapAreaMm2','removedAreaMm2','sourceLengthOffcutAreaMm2','finishingLengthOffcutAreaMm2','geometricCutAreaMm2']}
    for fi,eave in enumerate(eaves):
        fid='F'+str(fi+1);d=s['drawings'][fi];assert d['faceId']==fid and d['eave']==eave
        a,b=[vertex[v] for v in eave];axis=0 if a[0]!=b[0] else 1;other=1-axis;direction=1 if b[axis]>a[axis] else -1
        inward=1 if vertex['A'][other]>a[other] else -1;run=abs(F(vertex['A'][other])-a[other]);rise=h
        factor=(run*run+rise*rise)/(run*run);E=field(factor);assert q(d['vScaleSquared'])==factor
        B=abs(b[axis]-a[axis]);C=[(E(0),E(0)),(E(B),E(0)),(E(F(B,2)),E(0,run))]
        N=1 if B<=G else 1+(B-G+WORK-1)//WORK
        rr=[r for r in s['schedule'] if r['faceId']==fid];assert len(rr)==N==len(d['sheets'])==s['faces'][fi]['count']
        count=0;keptTotal=E(0);freshTotal=E(0);lapTotal=E(0);right=0
        pointset([(x.value(),y.value()) for x,y in C],d['coverPolygon'])
        for i,r in enumerate(rr):
            u=i*WORK;assert r['id']==fid+'-'+str(i+1).zfill(2);assert r['origin']=={'u':u,'v':0}
            K=clean(band(C,u,u+G,E));local=[(x-u,y) for x,y in K];R=max(y for x,y in local)
            height2=(run*run+rise*rise);peak=max(min(F(2)*F(x.value())/B,F(2)*(B-F(x.value()))/B) for x,y in K)
            # x is rational even though true y lies in a quadratic extension.
            square=height2*peak*peak;length=selected(square);assert length<=6000
            assert r['requiredLengthSquaredMm2']=={'n':str(square.numerator),'d':str(square.denominator)}
            assert r['lengthMm']==length;near(r['requiredLengthMm'],R.value())
            pointset([(x.value(),y.value()) for x,y in local],r['installedFootprint']['polygon'])
            pointset([(x.value(),y.value()) for x,y in K],r['globalPolygon'])
            declared=[(E(q(p[0])),E(0,q(p[1]))) for p in r['installedFootprint']['polygonUw']]
            assert area(intersect(local,declared))==area(local)==area(declared)
            blank=[(E(0),E(0)),(E(G),E(0)),(E(G),E(6000)),(E(0),E(6000))]
            assert r['sourceBlank']['id']==r['id']+'-B6000';assert r['sourceBlank']['lengthMm']==6000 and r['sourceBlank']['widthMm']==G
            assert r['sourceBlank']['polygon']==[[0,0],[G,0],[G,6000],[0,6000]]
            pieces=[];classified={k:E(0) for k in ['SOURCE_LENGTH','FINISH_LENGTH','CONTOUR_TRIM']}
            for o in r['offcuts']:
                assert o['sheetId']==r['id'] and o['sourceBlankId']==r['sourceBlank']['id'] and o['reusable'] is False
                if o['kind']=='CONTOUR_TRIM':p=[(E(q(t[0])),E(0,q(t[1]))) for t in o['polygonUw']]
                elif o['kind']=='SOURCE_LENGTH':p=[(E(0),E(length)),(E(G),E(length)),(E(G),E(6000)),(E(0),E(6000))]
                elif o['kind']=='FINISH_LENGTH':p=[(E(0),R),(E(G),R),(E(G),E(length)),(E(0),E(length))]
                else:raise AssertionError(o['kind'])
                assert area(p)>0;pointset([(x.value(),y.value()) for x,y in p],o['polygon']);near(area(p).value(),o['areaMm2']);pieces.append(p);classified[o['kind']]+=area(p)
            regions=[local,*pieces]
            for p in regions:assert area(p)>0 and area(intersect(p,blank))==area(p)
            for p,t in combinations(regions,2):assert area(intersect(p,t))==0,(r['id'],'overlap')
            assert sum((area(p) for p in regions),E(0))==E(6000*G),(r['id'],'gap')
            fresh=area(band(K,right,u+G,E));retained=area(local);lap=retained-fresh;removed=E(G*6000)-retained
            freshTotal+=fresh;keptTotal+=retained;lapTotal+=lap;right=u+G
            for key,val in [('retainedAreaMm2',retained),('newCoverAreaMm2',fresh),('lapAreaMm2',lap),('removedAreaMm2',removed)]:near(r[key],val.value())
            expectedCuts=[]
            if length<6000:expectedCuts.append(('SOURCE_LENGTH',[(0,length),(G,length)]))
            if E(length)>R:expectedCuts.append(('FINISH_LENGTH',[(0,R.value()),(G,R.value())]))
            for p,t in zip(local,local[1:]+local[:1]):
                if p[1]==0 and t[1]==0 or p[0]==0 and t[0]==0 or p[0]==G and t[0]==G or p[1]==R and t[1]==R:continue
                expectedCuts.append(('CONTOUR_TRIM',[(x.value(),y.value()) for x,y in [p,t]]))
            assert len(r['cutOperations'])==len(expectedCuts)
            for op,(kind,ends) in zip(r['cutOperations'],expectedCuts):
                assert op['kind']==kind and op['status']=='UNVERIFIED' and op['sheetId']==r['id'] and op['sourceBlankId']==r['sourceBlank']['id'];pointset([op['from'],op['to']],ends)
            upper=sorted([(x.value(),y.value()) for x,y in local if y>0]);marks=r['markingPoints'];assert len(upper)==len(marks)
            for j,(mark,pt) in enumerate(zip(marks,upper)):
                assert mark['id']==chr(65+j);pointset([mark['point']],[pt])
            for (x,y),(px,py) in zip(r['installedFootprint']['polygon'],r['planPolygon']):
                near(([px,py][axis]-a[axis])*direction,u+x);near(([px,py][other]-a[other])*inward,y/sqrt(float(factor)))
            if main:
                exp=next(t for t in REF['sheets'] if t['sheetId']==r['id']);assert length==exp['selectedLengthMm'];pointset(r['installedFootprint']['polygon'],exp['retainedLocalPolygon'])
                for key,expected in [('retainedAreaMm2',retained),('sideLapAreaMm2',lap),('newCoverAreaMm2',fresh),('removedAreaMm2',removed)]:near(exp[key],expected.value())
            ids += [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[c['id'] for c in r['cutOperations']]]
            vals={'retainedAreaMm2':retained.value(),'coverAreaMm2':fresh.value(),'lapAreaMm2':lap.value(),'removedAreaMm2':removed.value(),'sourceLengthOffcutAreaMm2':classified['SOURCE_LENGTH'].value(),'finishingLengthOffcutAreaMm2':classified['FINISH_LENGTH'].value(),'geometricCutAreaMm2':classified['CONTOUR_TRIM'].value()}
            for key,val in vals.items():total[key]+=val
            rows.append({'sheetId':r['id'],'sourceBlankId':r['sourceBlank']['id'],'selectedMm':length,'partitionExact':True,'pairwiseDisjointExact':True,'retainedExact':retained.exact(),'lapExact':lap.exact(),'removedExact':removed.exact(),**vals})
        assert freshTotal==area(C) and keptTotal==freshTotal+lapTotal
        near(s['faces'][fi]['metrics']['coverAreaMm2'],freshTotal.value())
        faces.append({'faceId':fid,'eave':eave,'sources':N,'exactCoverage':True,'coverMm2':freshTotal.value()})
    assert len(ids)==len(set(ids));assert len(rows)==s['metrics']['blankCount'];assert s['metrics']['grossAreaMm2']==len(rows)*G*6000 and s['metrics']['runningLengthMm']==len(rows)*6000
    for key,val in total.items():near(s['metrics'][key],val)
    if main:
        assert len(rows)==36;assert s['metrics']['selectedRunningLengthMm']==109560
        for key,val in total.items():near(val,REF['metrics'][key])
    return {'sources':rows,'faces':faces,'uniqueIDs':len(ids),'totals':total,'status':'PASS'}

def main():
    cases=json.loads((OUT/'number-cases.json').read_text('utf-8'));reports={}
    for name,case in cases.items():
        # Independently verify every base length even when no stock ledger exists.
        L,W,h=[int(case['input']['params'][k]) for k in ['L','W','h']]
        lengths=[]
        for fi,(B,run) in enumerate([(L,F(W,2)),(W,F(L,2)),(L,F(W,2)),(W,F(L,2))],1):
            for i in range(1+(B-1150+1099)//1100 if B>1150 else 1):
                a=i*1100;b=min(B,a+1150);xs=[F(a),F(b)]
                if a<=F(B,2)<=b:xs.append(F(B,2))
                peak=max(min(2*x/B,2*(B-x)/B) for x in xs);square=(run*run+h*h)*peak*peak
                row=next(r for r in case['base']['schedule'] if r['id']==f'F{fi}-{i+1:02d}')
                assert q(row['requiredLengthSquaredMm2'])==square and row['lengthMm']==selected(square)
                lengths.append(selected(square))
        assert len(lengths)==case['base']['metrics']['blankCount'];assert max(lengths)==case['maxSelectedMm'];assert (max(lengths)<=6000)==case['stockPossible']
        if case['stockPossible']:reports[name]=audit(case['snapshot'],name=='P13')
        else:
            assert 'snapshot' not in case and 'Общая закупка отклонена' in case['message'];reports[name]={'status':'WHOLE_ROOF_REJECTED','maxSelectedMm':case['maxSelectedMm']}
    browser=json.loads((OUT/'browser/snapshot.json').read_text('utf-8'));assert browser==cases['P13']['snapshot'];audit(browser,True)
    # The independent verifier must detect geometrical/ID/direction/cut mutations.
    mutations=[('keep vertex',lambda x:x['schedule'][0]['installedFootprint']['polygon'][0].__setitem__(0,1)),('offcut vertex',lambda x:x['schedule'][0]['offcuts'][0]['polygon'][0].__setitem__(0,1)),('duplicate ID',lambda x:x['schedule'][1].__setitem__('id','F1-01')),('wrong eave',lambda x:x['drawings'][2]['eave'].reverse()),('missing diagonal',lambda x:x['schedule'][13]['cutOperations'].pop()),('wrong apex',lambda x:x['geometryInput']['model']['vertices']['A'].__setitem__(0,5001)),('reuse',lambda x:x.__setitem__('offcutReuseAllowed',True))]
    rejected=[]
    for name,edit in mutations:
        data=copy.deepcopy(browser);edit(data)
        try:audit(data,True)
        except (AssertionError,KeyError,ValueError):rejected.append(name)
        else:raise AssertionError('Mutation accepted: '+name)
    result={'status':'PASS','method':'INDEPENDENT_XYZ_EXACT_QUADRATIC_FIELD_POLYGON_INTERSECTION_PARTITION','shapelyAvailable':False,'mainFixtureUnmodified':True,'cases':reports,'adversarialVerifierMutationsRejected':rejected,'browserEqualsPackagedRuntime':True}
    (OUT/'independent-oracle.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8')
    with (OUT/'all-36-sources.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(reports['P13']['sources'][0]));w.writeheader();w.writerows(reports['P13']['sources'])
    print('PASS independent exact source partition, every diagonal, mark, orientation, ID and Main oracle:',len(reports['P13']['sources']),'sources;',reports['P13']['uniqueIDs'],'IDs;',len(rejected),'verifier mutations rejected')
if __name__=='__main__':main()
