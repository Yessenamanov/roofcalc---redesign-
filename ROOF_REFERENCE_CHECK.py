"""Design-only, independent reference checks; not a production layout engine.
Run: python ROOF_REFERENCE_CHECK.py
"""
import json, math
from pathlib import Path
from shapely.geometry import Polygon, box

DATA = json.loads(Path(__file__).with_name("ROOF_TEST_CONTRACT.json").read_text())

def det(a,b,c):
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])

def evaluate(f):
    x=f['input']; k=f['rule']; e=f['expected']
    if k=='allowed_order_lengths':
        invalid=x['ordered_length_mm'] not in x['allowed_lengths_mm']
        assert invalid and x['rules_origin']=='TEST_ONLY'
    elif k=='shared_edge_consistency':
        assert abs(x['edge_a_mm']-x['edge_b_mm']) > x['uncertainty_mm']
    elif k=='composition_requires_rules':
        assert len(x['physical_lengths_mm'])>1 and any(x[t] is None for t in ('end_lap_mm','joint_support','phase_compatibility'))
    elif k=='print_result_snapshot':
        assert x['calculation_input_hash']!=x['selected_input_hash'] and not x['historical_print_explicit']
        assert e['export_gate']=='BLOCKED'
    elif k=='hip_ridge_coordinates_required':
        assert x['eave_L_mm']>0 and x['eave_W_mm']>0 and x['ridge_height_mm']>0
        assert x['ridge_start'] is None and x['ridge_end'] is None
        # e.g. (a,c,b)=(2000,2000,4000) and (3000,3000,4000) both satisfy inputs
    elif k=='shared_vertex_z':
        assert max(x['shared_vertex_observations_z_mm'])-min(x['shared_vertex_observations_z_mm']) > 2*x['uncertainty_mm']
    elif k=='face_coplanarity':
        import numpy as np
        p=np.array(x['vertices_mm'],dtype=float)
        n=np.cross(p[1]-p[0],p[2]-p[0]);n /= np.linalg.norm(n)
        assert abs(np.dot(p[3]-p[0],n)) > x['uncertainty_mm']
    elif k=='full_strip_coverage':
        tri=Polygon(x['triangle_uv_mm'])
        col=box(x['strip_u_interval_mm'][0],0,x['strip_u_interval_mm'][1],6000)
        sheet=box(x['strip_u_interval_mm'][0],0,x['strip_u_interval_mm'][1],x['sheet_max_v_mm'])
        gap=tri.intersection(col).difference(sheet)
        assert abs(gap.area/1e6-e['uncovered_area_m2'])<1e-10
    elif k=='diagonal_cut_permission':
        assert x['geometry_fully_covered'] and x['diagonal_cut_rule'] is None
    elif k=='supported_face_shape':
        if x['shape_known']:
            assert len(x['face_uv_mm'])==5 and Polygon(x['face_uv_mm']).is_valid
        else:
            assert x['face_uv_mm'] is None
    elif k=='measurement_intervals_and_lateral_orientation':
        lo=max(x['lower_width_mm']-x['lower_uncertainty_mm'],x['upper_width_mm']-x['upper_uncertainty_mm'])
        hi=min(x['lower_width_mm']+x['lower_uncertainty_mm'],x['upper_width_mm']+x['upper_uncertainty_mm'])
        assert [lo,hi]==e['compatible_width_intersection_mm'] and not x['lateral_boundary_control']
    elif k=='rectangle_or_trapezoid':
        assert x['lower_width_mm']!=x['upper_width_mm'] and x['known_parallel_bases'] and not x['explicit_shape_change_confirmed']
        assert abs((x['lower_width_mm']+x['upper_width_mm'])*x['height_mm']/2/1e6-24.08)<1e-10
    elif k=='existing_roof_with_old_plan':
        assert x['roof_is_existing'] and x['only_old_documented_plan'] and not x['current_site_measurement']
    elif k=='joint_geometry_profile_interaction':
        assert x['triangle_tested_separately'] and x['end_lap_tested_separately'] and not x['diagonal_end_lap_joint_tested']
    elif k=='triangle_vertex_not_located':
        assert x['base_mm']==11300 and x['altitude_mm']==6850
        assert x['apex_u_mm'] is None and x['altitude_measurement_frame']=='UNKNOWN'
        assert abs(x['base_mm']*x['altitude_mm']/2/1e6-e['conditional_area_m2'])<1e-12
        assert e['candidate_status']=='DRAFT' and e['order_export_gate']=='BLOCKED'
    else: raise AssertionError('Unhandled '+k)
    assert e.get('candidate_status','') in ('DRAFT','INVALID','UNVERIFIED_PROFILE','')
    return f['id'],e['diagnostic']

def tri3(a,b,c):
    import numpy as np
    a,b,c=map(lambda q:np.array(q,dtype=float),[a,b,c]);return float(np.linalg.norm(np.cross(b-a,c-a))/2)

def area3(points):
    return sum(tri3(points[0], points[i],points[i+1]) for i in range(1,len(points)-1))/1e6

def area2_on_plane(points):
    import numpy as np
    p=np.array(points,dtype=float);a=p[0];e1=p[1]-a;e1=e1/np.linalg.norm(e1)
    n=np.cross(p[1]-a,p[2]-a); n=n/np.linalg.norm(n);e2=np.cross(n,e1)
    xy=[(float(np.dot(v-a,e1)),float(np.dot(v-a,e2))) for v in p]
    return Polygon(xy).area/1e6

def check_roof(ids, expected):
    vals=[]
    for face in ids:
        a=area3(face); b=area2_on_plane(face)
        assert abs(a-b)<1e-10
        vals.append(a)
    actual=sum(vals)
    assert abs(actual-expected)<1e-6, (actual,expected)
    return actual

def simple_oracles():
    a=(16000*4500+16000*5000)/1e6
    assert a==152 and math.ceil(16000/1100)==15
    l=math.hypot(4000,2000)
    assert abs(l-4472.13595499958)<1e-8
    tri=Polygon([(0,0),(6000,0),(2000,4000)])
    assert tri.area/1e6==12.0
    # first strip: top boundary v=2u for 0<=u<=1100
    assert 2*1100==2200 and 2*550==1100
    trap=Polygon([(0,0),(6000,0),(5000,4000),(500,4000)])
    assert trap.area/1e6==21.0
    assert (6000-5*1100,6040-5*1100)==(500,540)
    d=math.hypot(6000,4000)
    assert abs(d-7211.102550928)<1e-8 and abs((7225-d)-13.897449072)<1e-8
    return {'S01':a,'S02':l,'S03':tri.area/1e6,'S04':trap.area/1e6,'S05':(500,540),'S06':d}

def geometry_oracles():
    E0=(0,0,0);E1=(12000,0,0);E2=(12000,8000,0);E3=(0,8000,0)
    roofs={}
    for key,r0,r1,exp in [
        ('S11',(3000,4000,3000),(9000,4000,3000),123.941125497),
        ('S12',(2000,3500,2800),(9600,3500,2800),124.380423828)]:
        faces=[[E0,E1,r1,r0],[E1,E2,r1],[E2,E3,r0,r1],[E3,E0,r0]]
        roofs[key]=check_roof(faces,exp)
    apex=(6000,4000,3000)
    roofs['S13']=check_roof([[E0,E1,apex],[E1,E2,apex],[E2,E3,apex],[E3,E0,apex]],113.665631460)
    E2b=(12000,9000,0);E3b=(0,9000,0);R0=(0,4000,3000);R1=(12000,4000,3000)
    roofs['S19']=check_roof([[E0,E1,R1,R0],[E2b,E3b,R0,R1]],129.971422738)
    R1c=(9000,4000,3000)
    roofs['S20']=check_roof([[E0,E1,R1c,R0],[E1,E2,R1c],[E2,E3,R0,R1c]],121.970562748)
    return roofs

def machine_geometry_oracle_checks():
    data=json.loads(Path("ROOF_GEOMETRY_ORACLES.json").read_text())
    expected={'S11':123.941125497,'S12':124.380423828,'S13':113.665631460,'S19':129.971422738,'S20':121.970562748}
    for f in data['positives']:
        if f['kind']!='CONNECTED_ROOF_3D':
            continue
        vertices=f['vertices']
        faces=[[vertices[key] for key in ids] for ids in f['faces']]
        assert abs(check_roof(faces,f['expected']['areaM2'])-expected[f['id']])<1e-6
    return len(expected)

if __name__=='__main__':
    fixtures=[evaluate(f) for f in DATA['cases']]
    roofs=geometry_oracles()
    machine_geometry_oracle_checks()
    basics=simple_oracles()
    print('DESIGN CASES CHECKED', len(fixtures))
    for fid,value in basics.items(): print(fid,'MATH-ORACLE',value)
    for fid,diag in fixtures: print(fid,'OK',diag)
    for fid,area in roofs.items(): print(fid,'CROSS-CHECKED 3D',f'{area:.9f}','m2')
    print('IMPORTANT: NO APPLICATION UNDER TEST; CASES TEST THEIR OWN ASSUMPTIONS ONLY')
