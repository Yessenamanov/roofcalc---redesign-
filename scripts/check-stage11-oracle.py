"""Independent standard-library polygon oracle; no production JS geometry calls.

Vertical arrangement sweep integrates unions and multiplicity from edge lines.
All vertex events AND pairwise active-edge crossings divide linear intervals.
Only arithmetic roundoff is compared to the returned numeric area bound.
"""
import json, math, time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'verification/stage11'
started=time.perf_counter()
def area(poly):
    if len(poly)<3:return 0.0
    x,y=poly[0]
    return abs(math.fsum((a[0]-x)*(b[1]-y)-(b[0]-x)*(a[1]-y) for a,b in zip(poly,poly[1:]+poly[:1])))/2

def clip(subject, boundary):
    orientation=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(boundary,boundary[1:]+boundary[:1]))
    sign=1 if orientation>0 else -1
    for a,b in zip(boundary,boundary[1:]+boundary[:1]):
        def distance(p):return sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))
        result=[]
        for p,q in zip(subject,subject[1:]+subject[:1]):
            dp,dq=distance(p),distance(q)
            if dp>=0:result.append(p)
            if (dp>=0)!=(dq>=0):
                t=dp/(dp-dq);result.append([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])])
        subject=result
        if not subject:break
    return subject

def union_area(polygons):
    edges=[];events=set()
    for i,p in enumerate(polygons):
        for a,b in zip(p,p[1:]+p[:1]):
            events.add(a[0])
            if a[0]==b[0]:continue
            if b[0]<a[0]:a,b=b,a
            slope=(b[1]-a[1])/(b[0]-a[0]);edges.append((a[0],b[0],slope,a[1]-slope*a[0],i))
    # Every crossing is an event, including crossings of removed-piece edges.
    for i,a in enumerate(edges):
        for b in edges[i+1:]:
            lo,hi=max(a[0],b[0]),min(a[1],b[1])
            if lo>=hi or a[2]==b[2]:continue
            x=(b[3]-a[3])/(a[2]-b[2])
            if lo<x<hi:events.add(x)
    events=sorted(events);total=0.0
    for lo,hi in zip(events,events[1:]):
        mid=(lo+hi)/2
        if mid==lo or mid==hi:continue
        hits={}
        for x0,x1,m,c,i in edges:
            if x0<mid<x1:hits.setdefault(i,[]).append(m*mid+c)
        intervals=sorted((min(v),max(v)) for v in hits.values() if len(v)>=2)
        if not intervals:continue
        bottom,top=intervals[0];length=0.0
        for a,b in intervals[1:]:
            if a>top:length+=top-bottom;bottom,top=a,b
            else:top=max(top,b)
        total+=(hi-lo)*(length+top-bottom)
    return total

def near(a,b,bound,label):
    assert math.isfinite(a) and math.isfinite(b) and abs(a-b)<=bound,(label,a,b,bound)

records=[];count=0;max_difference=0.0
for entry in json.loads((OUT/'number-snapshots.json').read_text(encoding='utf-8')):
    s=entry['snapshot'];bound=s['validation']['numericAreaErrorBoundMm2'];m=s['metrics']
    totals={'gross':0.,'retained':0.,'removed':0.,'cover':0.,'lap':0.}
    for drawing in s['drawings']:
        cover=drawing['coverPolygon'];kept=[];gross=retained=removed=0.
        for sheet in drawing['sheets']:
            count+=1;b=sheet['blank'];x,y,w,h=(b[k] for k in ['x','y','width','height'])
            blank=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];p=sheet['keptPolygon'];ar=area(p);cut=sheet['removedPolygons']
            near(area(clip(p,cover)),ar,bound,'Retained inside required cover')
            near(area(clip(p,blank)),ar,bound,'Retained inside physical blank')
            near(ar,sheet['retainedAreaMm2'],bound,'Retained shoelace')
            near(w*h,ar+sum(area(q) for q in cut),bound,'Blank = retained + removed')
            near(union_area([p]+cut),w*h,bound,'Blank partition union')
            for q in cut:near(area(clip(q,blank)),area(q),bound,'Removed inside blank')
            # Every declared diagonal cut lies along a retained-contour edge.
            for c in sheet['cuts']:
                if c['edge']!='DIAGONAL':continue
                assert any([c['x1'],c['y1']]==a and [c['x2'],c['y2']]==z for a,z in zip(p,p[1:]+p[:1]))
            kept.append(p);gross+=w*h;retained+=ar;removed+=sum(area(q) for q in cut)
        covered=union_area(kept);target=area(cover)
        near(covered,target,bound,'Union exactly covers RequiredCover: no hole / excess')
        fm=next(f['metrics'] for f in s['faces'] if f['faceId']==drawing['faceId'])
        lap=retained-covered
        near(lap,fm['sideLapAreaMm2']+fm['endLapAreaMm2'],bound,'Multiplicity equals permitted laps')
        # All pairwise positive intersections must be same-row end laps or
        # cross-column side laps; verify their geometry against overlap polygons.
        declared=[p for sh in drawing['sheets'] for p in sh['overlapPolygons']]
        near(sum(area(p) for p in declared),lap,bound,'Declared lap partition')
        for i,first in enumerate(drawing['sheets']):
            for second in drawing['sheets'][i+1:]:
                intersection=area(clip(first['keptPolygon'],second['keptPolygon']))
                if intersection<=bound:continue
                if first['rowId']==second['rowId']:
                    assert abs(first['part']-second['part'])==1,('Nonadjacent end overlap',first['id'],second['id'])
                    joint=next(j for j in s['joints'] if {j['lowerSheetId'],j['upperSheetId']}=={first['id'],second['id']})
                    near(intersection,area(joint['polygon']),bound,'Same row intersection equals declared end joint')
                else:
                    assert abs(first['sequence']-second['sequence'])==1,('Unexpected side overlap',first['id'],second['id'])
                    expected=max(0,min(first['origin']['u']+first['widthMm'],second['origin']['u']+second['widthMm'])-max(first['origin']['u'],second['origin']['u']))
                    near(expected,float(s['input']['grossWidthMm'])-float(s['input']['workingWidthMm']),1e-8,'Permitted side overlap width')
        for key,value in [('gross',gross),('retained',retained),('removed',removed),('cover',target),('lap',lap)]:totals[key]+=value
        max_difference=max(max_difference,abs(covered-target))
    for key,metric in [('gross','grossAreaMm2'),('retained','retainedAreaMm2'),('removed','removedAreaMm2'),('cover','coverAreaMm2'),('lap','lapAreaMm2')]:near(totals[key],m[metric],bound,key)
    near(totals['gross'],totals['cover']+totals['lap']+totals['removed'],bound,'Total physical material balance')
    assert sum(g['count'] for g in s['groups'])==len(s['schedule'])
    assert sorted(i for g in s['groups'] for i in g['ids'])==sorted(r['id'] for r in s['schedule'])
    records.append({'key':entry['key'],'sheets':len(s['schedule']),'independentUnionAndPartition':True})
report={'status':'PASS','cases':len(records),'sheets':count,'durationSeconds':time.perf_counter()-started,'maxUnionAreaDifferenceMm2':max_difference,'method':'independent Python edge-arrangement union sweep, convex clipping and translated shoelace; no production geometry helpers','records':records}
(OUT/'oracle.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='records'}))
