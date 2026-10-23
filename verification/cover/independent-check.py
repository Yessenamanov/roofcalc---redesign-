"""Independent numerical oracle for RequiredCover/compound snapshots.

No production imports or network. Python standard library is sufficient:
convex intersections and an independent vertical interval integration prove
coverage and partition overlaps. The integration splits at every segment
intersection, so union length is linear inside each integration slab.
Numerical tolerances concern serialized floating arithmetic, not field survey.
"""
from collections import defaultdict
from itertools import combinations
from math import hypot, gcd, isfinite, sqrt
from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
POINT_TOL = 2e-6


def near(actual, expected, label, scale=None):
    tolerance = max(0.0001, abs(expected if scale is None else scale) * 2e-11)
    assert isfinite(actual) and abs(actual - expected) <= tolerance, (
        f"{label}: actual={actual}, expected={expected}, tolerance={tolerance}"
    )


def signed_area(poly):
    return sum(a[0]*b[1]-a[1]*b[0]
               for a, b in zip(poly, poly[1:]+poly[:1])) / 2


def area(poly):
    return abs(signed_area(poly))


def cross(a, b):
    return a[0]*b[1]-a[1]*b[0]


def subtract(a, b):
    return [a[0]-b[0], a[1]-b[1]]


def clean(poly):
    result = []
    for point in poly:
        if not result or hypot(*subtract(point, result[-1])) > 1e-9:
            result.append(point)
    if len(result) > 1 and hypot(*subtract(result[0], result[-1])) < 1e-9:
        result.pop()
    return result


def intersection(subject, clip):
    """Independent general convex polygon intersection."""
    output = list(subject)
    sign = 1 if signed_area(clip) >= 0 else -1
    for a, b in zip(clip, clip[1:]+clip[:1]):
        source, output = output, []
        direction = subtract(b, a)
        for p, q in zip(source, source[1:]+source[:1]):
            vp = sign*cross(direction, subtract(p, a))
            vq = sign*cross(direction, subtract(q, a))
            if vp >= -1e-8:
                output.append(p)
            if (vp >= 0) != (vq >= 0):
                t = vp/(vp-vq)
                output.append([p[j]+t*(q[j]-p[j]) for j in range(2)])
        output = clean(output)
    return output


def rectangle(x, y, width, height):
    return [[x, y], [x+width, y], [x+width, y+height], [x, y+height]]


def union_area(polygons):
    """Integrate a union of convex polygons, without polygon-boolean helpers."""
    polygons = [clean(p) for p in polygons if area(p) > 1e-8]
    if not polygons:
        return 0.0
    edges = [(a, b) for p in polygons for a, b in zip(p, p[1:]+p[:1])]
    xs = {p[0] for poly in polygons for p in poly}
    for (a, b), (c, d) in combinations(edges, 2):
        ab, cd = subtract(b, a), subtract(d, c)
        denominator = cross(ab, cd)
        if abs(denominator) < 1e-12:
            continue
        ca = subtract(c, a)
        t, u = cross(ca, cd)/denominator, cross(ca, ab)/denominator
        if 0 < t < 1 and 0 < u < 1:
            xs.add(a[0]+t*ab[0])

    def width(x):
        intervals = []
        for poly in polygons:
            values = []
            for a, b in zip(poly, poly[1:]+poly[:1]):
                if a[0] != b[0] and min(a[0], b[0]) <= x <= max(a[0], b[0]):
                    values.append(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]))
                elif a[0] == b[0] == x:
                    values.extend([a[1], b[1]])
            if values:
                intervals.append([min(values), max(values)])
        if not intervals:
            return 0.0
        intervals.sort()
        total, left, right = 0.0, *intervals[0]
        for a, b in intervals[1:]:
            if a > right:
                total += right-left
                left, right = a, b
            else:
                right = max(right, b)
        return total+right-left

    # The midpoint rule is exact for a linear interval-union width; avoiding
    # slab endpoints also handles coincident vertical edges unambiguously.
    xs = sorted(xs)
    return sum((b-a)*width((a+b)/2) for a, b in zip(xs, xs[1:]) if b-a > 1e-9)


def same_polygon(actual, expected, label):
    near(area(actual), area(expected), label+" area")
    near(area(actual)+area(expected)-2*area(intersection(actual, expected)),
         0, label+" symmetric difference", area(expected))


def chart(model, vertex_ids, eave):
    vertices = model["vertices"]
    a, b = [vertices[key] for key in eave]
    axis = 0 if a[0] != b[0] else 1
    other = 1-axis
    direction = 1 if b[axis] > a[axis] else -1
    point = next(vertices[key] for key in vertex_ids if vertices[key][other] != a[other])
    inward = 1 if point[other] > a[other] else -1
    run, rise = (point[other]-a[other])*inward, point[2]-a[2]
    scale = hypot(run, rise)/run
    poly = [[(vertices[key][axis]-a[axis])*direction,
             (vertices[key][other]-a[other])*inward*scale] for key in vertex_ids]

    def xyz(point):
        result = list(a)
        result[axis] += direction*point[0]
        result[other] += inward*point[1]/scale
        result[2] += point[1]/scale*rise/run
        return result

    return poly, xyz


def hull(points):
    points = sorted(set(tuple(p) for p in points))
    lower, upper = [], []
    for chain, sequence in ((lower, points), (upper, reversed(points))):
        for point in sequence:
            while len(chain) >= 2 and cross(subtract(chain[-1],chain[-2]),subtract(point,chain[-1])) <= 1e-7:
                chain.pop()
            chain.append(point)
    return [list(p) for p in lower[:-1]+upper[:-1]]


def required_reference(snap, fi, measured):
    """Solve shifted edge equations, then take the feasible-vertex convex hull.

    This differs from the production rational rectangular half-plane clipper.
    Original 3D geometry, supplied boundary values and edge incidence determine
    the equations; serialized production cover polygons are never inputs.
    """
    fid = f"F{fi+1}"
    boundary = snap["calculationInput"]["boundary"]["faces"][fid]
    eave, ridge = float(boundary["eaveMm"]), float(boundary["ridgeMm"])
    model = snap["geometryInput"]["model"]
    vertices = model["faces"][fi]
    eave_ids = snap["geometryInput"]["eaves"][fi]
    sign = 1 if signed_area(measured) >= 0 else -1
    lines = []
    for i, (p, q) in enumerate(zip(measured,measured[1:]+measured[:1])):
        ids = {vertices[i],vertices[(i+1)%len(vertices)]}
        edge = next(x for x in snap["edges"] if set(x["vertexIds"]) == ids)
        if ids == set(eave_ids):
            lines.append([0,1,eave])
        elif edge["kind"] == "RIDGE":
            lines.append([0,-1,p[1]-ridge])
        else:
            dx, dy = subtract(q,p)
            lines.append([-sign*dy, sign*dx, sign*(dy*p[0]-dx*p[1])])
    feasible = []
    for (a,b,c),(d,e,f) in combinations(lines,2):
        determinant = a*e-b*d
        if abs(determinant) < 1e-12:
            continue
        point = [(b*f-c*e)/determinant,(c*d-a*f)/determinant]
        if all(A*point[0]+B*point[1]+C >= -1e-5 for A,B,C in lines):
            feasible.append(point)
    return hull(feasible)


def check_geometry(snap):
    model, eaves = snap["geometryInput"]["model"], snap["geometryInput"]["eaves"]
    expected_areas = []
    chart_maps = {}
    for i, ids in enumerate(model["faces"]):
        fid = f"F{i+1}"
        drawing = next(x for x in snap["drawings"] if x["faceId"] == fid)
        measured, xyz = chart(model, ids, eaves[i])
        same_polygon(drawing["measuredPolygon"], measured, fid+" measured")
        expected = required_reference(snap,i,measured)
        same_polygon(drawing["coverPolygon"],expected,fid+" independently transformed RequiredCover")
        expected_areas.append(area(measured))
        chart_maps[fid] = xyz
    near(snap["metrics"]["roofAreaMm2"], sum(expected_areas), "Original roof area")
    for shared in snap["requiredCover"]["sharedEdges"]:
        if shared["kind"] != "HIP":
            continue
        edge = next(x for x in snap["edges"] if x["id"] == shared["edgeId"])
        bottom,top = sorted([model["vertices"][v] for v in edge["vertexIds"]],key=lambda p:p[2])
        expected_endpoints = []
        for fid,actual in zip(shared["faceIds"],shared["eaveEndpoints3D"]):
            drawing = next(x for x in snap["drawings"] if x["faceId"] == fid)
            fi = int(fid[1:])-1
            measured,_ = chart(model,model["faces"][fi],eaves[fi])
            height = max(p[1] for p in measured)
            release = float(snap["calculationInput"]["boundary"]["faces"][fid]["eaveMm"])
            t = -release/height
            endpoint = [bottom[j]+t*(top[j]-bottom[j]) for j in range(3)]
            assert max(abs(a-b) for a,b in zip(endpoint,actual)) < POINT_TOL
            actual_poly3d = [chart_maps[fid](p) for p in drawing["coverPolygon"]]
            assert min(hypot(*(p[j]-endpoint[j] for j in range(3))) for p in actual_poly3d) < POINT_TOL
            expected_endpoints.append(endpoint)
        distance = hypot(*(a-b for a,b in zip(*expected_endpoints)))
        assert distance < POINT_TOL, "Shared HIP corner has different 3D coordinates"
        near(shared["endpointDistanceMm"],distance,"Shared HIP endpoint distance")
    return chart_maps


def check_snapshot(key, snap):
    assert snap["status"] == "DRAFT" and snap["orderExportAllowed"] is False
    assert snap["offcutReuseAllowed"] is False
    assert snap["material"] in ("PROFILED_SHEET", "METAL_TILE")
    maps = check_geometry(snap)
    total = defaultdict(float)
    ids, rows, joint_ids = set(), defaultdict(list), set()
    reports = []
    for drawing in snap["drawings"]:
        fid, cover = drawing["faceId"], drawing["coverPolygon"]
        local = defaultdict(float)
        row_polygons = defaultdict(list)
        all_polygons = []
        for sheet in drawing["sheets"]:
            sid, blank, kept = sheet["id"], sheet["blank"], sheet["keptPolygon"]
            assert sid not in ids, "Duplicate physical sheet ID"
            ids.add(sid)
            assert area(kept) > 0 and sheet["lengthRulesPassed"]
            assert blank["height"] > 0 and sheet["requiredLengthMm"] > 0
            assert sheet["requiredLengthMm"] <= blank["height"]+POINT_TOL
            if snap["material"] == "METAL_TILE":
                profile = snap["materialProfile"]
                pitch, phase = profile["modulePitchMm"], profile["modulePhaseMm"]
                if pitch is not None and phase is not None:
                    for y in sheet["moduleLinesMm"]:
                        assert blank["y"]-POINT_TOL <= y <= blank["y"]+blank["height"]+POINT_TOL
                        line_index = (y-phase)/pitch
                        assert abs(line_index-round(line_index)) < 1e-7, "Compound module phase drift"
                    for end,coordinate in (("lower",blank["y"]),("upper",blank["y"]+blank["height"])):
                        required_phase = profile[end+"EndPhaseMm"]
                        if required_phase is not None and profile["allow"+end.title()+"Trim"] != "YES":
                            near((coordinate-phase)%pitch,required_phase,"Independent preserved metal end phase")
            ideal = rectangle(blank["x"], blank["y"], blank["width"], sheet["requiredLengthMm"])
            expected = intersection(ideal, cover)
            same_polygon(kept, expected, sid+" installed footprint")
            same_polygon(sheet["cut_contour"], kept, sid+" schedule contour")
            gross = blank["width"]*blank["height"]
            rounding = blank["width"]*(blank["height"]-sheet["requiredLengthMm"])
            cuts = area(ideal)-area(kept)
            near(sheet["retainedAreaMm2"], area(kept), sid+" kept area")
            near(sheet["cutAreaMm2"], cuts, sid+" geometric cuts")
            near(sheet["roundingAreaMm2"], rounding, sid+" length residual")
            removed = sheet["removedPolygons"]
            near(union_area(removed), gross-area(kept), sid+" removed union")
            near(sum(area(p) for p in removed), gross-area(kept), sid+" disjoint removals")
            near(union_area(removed+[kept]), gross, sid+" blank partition")
            row_polygons[sheet["rowId"]].append(kept)
            rows[sheet["rowId"]].append(sheet)
            all_polygons.append(kept)
            for metric, value in {"blankCount":1,"runningLengthMm":blank["height"],
                                  "grossAreaMm2":gross,"retainedAreaMm2":area(kept),
                                  "geometricCutAreaMm2":cuts,"roundingAreaMm2":rounding}.items():
                local[metric] += value
        union = union_area(all_polygons)
        near(union, area(cover), fid+" coverage without holes")
        near(union_area([cover]+all_polygons), area(cover), fid+" no installed material outside cover")
        row_sum = sum(union_area(ps) for ps in row_polygons.values())
        local["coverAreaMm2"] = area(cover)
        local["roofAreaMm2"] = area(drawing["measuredPolygon"])
        local["endLapAreaMm2"] = local["retainedAreaMm2"]-row_sum
        local["sideLapAreaMm2"] = row_sum-union
        local["lapAreaMm2"] = local["endLapAreaMm2"]+local["sideLapAreaMm2"]
        local["removedAreaMm2"] = local["geometricCutAreaMm2"]+local["roundingAreaMm2"]
        local["jointCount"] = sum(len(ps)-1 for ps in row_polygons.values())
        reported = next(x for x in snap["faces"] if x["faceId"] == fid)["metrics"]
        for metric, value in local.items():
            near(reported[metric], value, fid+" "+metric)
            total[metric] += value
        near(local["grossAreaMm2"], sum(local[x] for x in (
            "coverAreaMm2", "sideLapAreaMm2", "endLapAreaMm2", "geometricCutAreaMm2", "roundingAreaMm2")), fid+" balance")
        reports.append({"faceId":fid, **local})
    for metric, value in total.items():
        near(snap["metrics"][metric], value, key+" whole roof "+metric)
    schedule = {x["id"]:x for x in snap["schedule"]}
    assert set(schedule) == ids and len(snap["schedule"]) == len(ids)
    grouped = []
    for group in snap["groups"]:
        assert group["count"] == len(group["ids"])
        for sid in group["ids"]:
            near(group["lengthMm"], schedule[sid]["lengthMm"], "Grouped length")
        grouped.extend(group["ids"])
    assert len(grouped) == len(ids) and set(grouped) == ids
    for joint in snap["joints"]:
        assert joint["id"] not in joint_ids
        joint_ids.add(joint["id"])
        lower, upper = schedule[joint["lowerSheetId"]], schedule[joint["upperSheetId"]]
        assert lower["rowId"] == upper["rowId"] == joint["rowId"]
        overlap = intersection(lower["cut_contour"], upper["cut_contour"])
        same_polygon(joint["polygon"], overlap, joint["id"]+" overlap")
        near(joint["endLapMm"], lower["origin"]["v"]+lower["requiredLengthMm"]-upper["origin"]["v"], "Joint lap")
    assert len(joint_ids) == total["jointCount"]
    optimization = snap["optimization"]
    assert optimization["checkedCandidates"] <= optimization["candidateLimit"]
    assert optimization["complete"] is False
    for row in optimization["rows"]:
        accepted = [x for x in row["candidates"] if x["accepted"]]
        assert accepted
        raw = snap["calculationInput"]
        profile = raw["metalProfile"] if raw["material"] == "METAL_TILE" else raw["roof"]
        minimum, maximum = float(profile["minMm"] or 0), float(profile["maxMm"] or 1000000000)
        step_key = "orderLengthStepMm" if raw["material"] == "METAL_TILE" else "stepMm"
        step = float(profile[step_key] or 0)
        origin = float(profile.get("orderLengthOriginMm") or 0)
        for candidate in accepted:
            assert candidate["parts"] == len(candidate["lengthsMm"]) == len(candidate["startsMm"])
            for length in candidate["lengthsMm"]:
                assert minimum-POINT_TOL <= length <= maximum+POINT_TOL
                if step:
                    grid = (length-origin)/step
                    assert abs(grid-round(grid)) < 1e-7, "Accepted candidate violates explicit length grid"
                for forbidden in profile.get("forbiddenIntervals",[]):
                    lower,upper = float(forbidden["fromMm"]),float(forbidden["toMm"])
                    inside_lower = length>lower or length==lower and forbidden["includeFrom"]
                    inside_upper = length<upper or length==upper and forbidden["includeTo"]
                    assert not (inside_lower and inside_upper), "Accepted candidate in forbidden interval"
            expected_gross = float(profile["grossWidthMm"])*sum(candidate["lengthsMm"])
            near(candidate["grossAreaMm2"],expected_gross,"Independently checked candidate gross")
        optimum = min((x["grossAreaMm2"], x["parts"]) for x in accepted)
        actual = rows[row["rowId"]]
        near(sum(x["widthMm"]*x["lengthMm"] for x in actual), optimum[0], "Best checked gross")
        assert len(actual) == optimum[1]
    assert optimization["checkedCandidates"] == sum(len(x["candidates"]) for x in optimization["rows"])
    return {"passed":True,"sheetCount":len(ids),"jointCount":len(joint_ids),"metrics":dict(total),"faces":reports}


def reference_controls():
    h2 = 1000*sqrt(34)
    diagonal = [[1100,0],[2250,0],[2250,3750],[1100,5500/3]]
    lower = intersection(diagonal, rectangle(1100,0,1150,3000))
    upper = intersection(diagonal, rectangle(1100,2800,1150,950))
    near(union_area([lower,upper]), 3210416.6666666665, "Independent diagonal union self-check")
    near(area(lower)+area(upper)-union_area([lower,upper]),102000,"Independent diagonal overlap self-check")
    return {
        "S19":{"face1HeightMm":5000,"face2HeightMm":h2,"rowCountPerFace":11,
                 "face1MinParts":2,"face2MinParts":3,"face1MinTotalLengthMm":5200,
                 "face2MinTotalLengthMm":6240,"face1MinGrossAreaMm2":65780000,"face2MinGrossAreaMm2":78936000},
        "S11_DIAGONAL":{"rowU":[1100,2250],"parts":[{"startMm":0,"lengthMm":3000},{"startMm":2800,"lengthMm":950}],
                         "coverAreaMm2":area(diagonal),"keptAreasMm2":[area(lower),area(upper)],
                         "endLapAreaMm2":102000,"grossAreaMm2":4542500,"geometricCutAreaMm2":1230083.3333333335},
        "S11_EQUAL_PITCH_EAVE100":{"params":{"L":12000,"W":8000,"h":3000,"a":4000},
                                    "roofAreaMm2":120000000,"coverAreaMm2":124032000,
                                    "sharedE0":[-80,-80,-60],"trapezoidFaceAreaMm2":41208000,"triangleFaceAreaMm2":20808000},
        "S11_DEFAULT_UNIFORM_EAVE100_INCOMPATIBLE":{"mainEaveZMm":-60,"hipEaveZMm":-100/sqrt(2)},
        "METAL_LOWER_PHASE_IMPOSSIBLE":{"pitchMm":350,"phaseMm":50,"eaveEndCoordinateMm":0,
                                         "requiredLowerPhaseMm":0,"actualLowerPhaseMm":300}}


def main():
    snapshots = json.loads((HERE/"snapshots.json").read_text(encoding="utf-8-sig"))
    results = {"oracle":"Python stdlib convex intersections + vertical interval union; no production imports",
               "runtime":sys.version,"controls":reference_controls(),"snapshots":{}}
    for key, snapshot in snapshots.items():
        if "error" in snapshot:
            raw = snapshot["calculationInput"]
            p = raw.get("metalProfile")
            if p and p["allowLowerTrim"] == "NO":
                pitch, phase, lower = (int(p[x]) for x in ("modulePitchMm","modulePhaseMm","lowerEndPhaseMm"))
                assert (-phase)%pitch != lower
                assert snapshot["error"]["status"] in ("INVALID","UNSUPPORTED")
                results["snapshots"][key] = {"passed":True,"rejected":True,"independentReason":"Lower end phase incompatible at the required eave"}
            elif key == "S11_INCOMPATIBLE_UNIFORM_EAVES":
                roof = raw["roof"]["params"]
                run_main, run_hip, rise = float(roof["W"])/2,float(roof["a"]),float(roof["h"])
                releases = raw["boundary"]["faces"]
                z_main = -float(releases["F1"]["eaveMm"])*rise/hypot(run_main,rise)
                z_hip = -float(releases["F2"]["eaveMm"])*rise/hypot(run_hip,rise)
                assert abs(z_main-z_hip) > 1
                assert snapshot["error"]["status"] == "UNSUPPORTED"
                results["snapshots"][key] = {"passed":True,"rejected":True,"independentReason":"Incompatible elevations of the shared HIP eave endpoint","face1EaveZMm":z_main,"face2EaveZMm":z_hip}
            else:
                raise AssertionError("Negative snapshot lacks independently proven contradiction: "+key)
        else:
            results["snapshots"][key] = check_snapshot(key, snapshot)
    long = snapshots["S19_COMPOUND"]
    for face_index,parts,gross in ((0,2,65780000),(1,3,78936000)):
        face = long["drawings"][face_index]
        assert len(face["sheets"]) == 11*parts
        near(long["faces"][face_index]["metrics"]["grossAreaMm2"],gross,"Independent long rectangular optimum")
    diagonal = [x for x in snapshots["S11_COMPOUND"]["schedule"] if x["rowId"] == "F1-R02"]
    assert len(diagonal) == 2
    assert sorted(x["lengthMm"] for x in diagonal) == [950,3000]
    # HIGH_FIRST wins the deterministic final tie; LOW_FIRST has equal gross
    # but a diagonally clipped end overlap. Verify both distinct geometries.
    assert [x["origin"]["v"] for x in diagonal] == [0,750]
    near(sum(x["retainedAreaMm2"] for x in diagonal),3440416.6666666665,"Independent selected diagonal kept sum")
    near(sum(x["endLapAreaMm2"] for x in diagonal),230000,"Independent selected diagonal end overlap")
    candidates = next(x for x in snapshots["S11_COMPOUND"]["optimization"]["rows"] if x["rowId"] == "F1-R02")["candidates"]
    clipped_joint = next(x for x in candidates if x["parts"] == 2 and x["policy"] == "LOW_FIRST")
    assert clipped_joint["accepted"] and clipped_joint["startsMm"] == [0,2800] and clipped_joint["lengthsMm"] == [3000,950]
    results["controls"]["S11_DIAGONAL"]["selectedAlternative"] = {
        "policy":"HIGH_FIRST","parts":[{"startMm":0,"lengthMm":950},{"startMm":750,"lengthMm":3000}],
        "endLapAreaMm2":230000,"retainedAreaMm2":3440416.6666666665}
    equal = snapshots["S11_EQUAL_PITCH_EAVE100"]
    near(equal["metrics"]["roofAreaMm2"],120000000,"Independent equal pitch original roof")
    near(equal["metrics"]["coverAreaMm2"],124032000,"Independent equal pitch transformed cover")
    regression = next(x for drawing in snapshots["S12_CONNECTED_EAVE100"]["drawings"] for x in drawing["sheets"] if x["id"] == "F4-02")
    removed, kept = regression["removedPolygons"], regression["keptPolygon"]
    near(sum(area(intersection(p,kept)) for p in removed),0,"S12 removed polygons do not contain installed material",area(kept))
    results["regression"] = {"case":"S12_CONNECTED_EAVE100/F4-02; nearly duplicated floating vertices",
                             "grossAreaMm2":regression["blank"]["width"]*regression["blank"]["height"],
                             "keptAreaMm2":area(kept),"removedUnionAreaMm2":union_area(removed),"passed":True}
    (HERE/"independent-results.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(f"Independent cover checks: {len(results['snapshots'])}/{len(snapshots)} PASS; "
          f"{sum(x.get('sheetCount',0) for x in results['snapshots'].values())} sheets; standard library, no JS imports.")


if __name__ == "__main__":
    main()
