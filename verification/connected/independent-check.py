"""Independent connected-roof oracle: integer 3D normals and Fraction sections.

Run with Python 3 (standard library only). Reads snapshots.json next to this file,
never imports a production JS module, and writes independent-results.json.
The five original records must match the unmodified source JSON. Extra records
are checked from their own geometryInput, so dimensional edits are audited too.
Floating output comparisons use an explicit numerical error budget, not a roof
measurement/installation tolerance. All geometric predicates in the oracle and
the maxima/grid decisions use exact fractions or integers.
"""
from collections import defaultdict
from decimal import Decimal, localcontext
from fractions import Fraction as F
from math import isqrt
from pathlib import Path
import json
import sys


HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
ORIGINAL_IDS = ("S11", "S12", "S13", "S19", "S20")
D = Decimal


def dec(value):
    if isinstance(value, F):
        return D(value.numerator) / D(value.denominator)
    return D(str(value))


def rational(value):
    if isinstance(value, dict):
        return F(int(value["n"]), int(value["d"]))
    return F(str(value))


def near(actual, expected, label, absolute="0.00001", relative="0.0000000000002"):
    actual, expected = dec(actual), dec(expected)
    error = abs(actual - expected)
    budget = max(D(absolute), abs(expected) * D(relative))
    assert actual.is_finite() and error <= budget, (
        f"{label}: {actual} != {expected}; error={error}, budget={budget}"
    )


def area2(points):
    return sum(a[0] * b[1] - a[1] * b[0]
               for a, b in zip(points, points[1:] + points[:1]))


def cross3(a, b):
    return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2],
            a[0]*b[1]-a[1]*b[0]]


def has_positive_overlap(a, b):
    # Separating-axis theorem for convex polygons, with exact Fraction axes.
    for poly in (a, b):
        for p, q in zip(poly, poly[1:] + poly[:1]):
            axis = (q[1]-p[1], p[0]-q[0])
            aa = [v[0]*axis[0]+v[1]*axis[1] for v in a]
            bb = [v[0]*axis[0]+v[1]*axis[1] for v in b]
            if max(aa) <= min(bb) or max(bb) <= min(aa):
                return False
    return True


def check_topology(model, original=None):
    vertices, faces = model["vertices"], model["faces"]
    assert 2 <= len(faces) <= 4
    assert all(len(p) == 3 and all(type(x) is int for x in p)
               for p in vertices.values()), "Noninteger geometry in oracle"
    incidence, neighbours = defaultdict(list), defaultdict(set)
    true_areas, plans = [], []
    for fi, ids in enumerate(faces):
        assert len(ids) in (3, 4) and len(set(ids)) == len(ids)
        p = [vertices[k] for k in ids]
        normal = [sum(cross3(a, b)[j] for a, b in zip(p, p[1:]+p[:1]))
                  for j in range(3)]
        assert sum(x*x for x in normal) > 0, "Degenerate face"
        for q in p:
            assert sum(normal[j]*(q[j]-p[0][j]) for j in range(3)) == 0, "Nonplanar face"
        true_areas.append(D(sum(x*x for x in normal)).sqrt()/2)
        plan = [[F(q[0]), F(q[1])] for q in p]
        assert area2(plan) > 0, "Inconsistent projected face orientation"
        plans.append(plan)
        for a, b in zip(ids, ids[1:]+ids[:1]):
            incidence[tuple(sorted((a, b)))].append((fi, a, b))
    for edge, uses in incidence.items():
        assert len(uses) in (1, 2), f"Nonmanifold edge {edge}"
        if len(uses) == 2:
            x, y = uses
            assert x[1:] == tuple(reversed(y[1:])), "Shared orientation mismatch"
            neighbours[x[0]].add(y[0]); neighbours[y[0]].add(x[0])
    visited, pending = set(), [0]
    while pending:
        face = pending.pop()
        if face not in visited:
            visited.add(face); pending.extend(neighbours[face]-visited)
    assert len(visited) == len(faces), "Disconnected roof"
    for fi in range(len(plans)):
        for fj in range(fi):
            assert not has_positive_overlap(plans[fi], plans[fj]), "Projected face overlap"
    xs = [p[0] for p in vertices.values()]; ys = [p[1] for p in vertices.values()]
    rectangle_area = F((max(xs)-min(xs))*(max(ys)-min(ys)))
    projected = sum(area2(p)/2 for p in plans)
    assert rectangle_area == projected, "Hole or unsupported nonrectangular footprint"
    # Faces are inside the rectangle, nonoverlapping, and have its exact area.
    # Consequently no positive-area hole can remain in this supported footprint.
    if original:
        exp = original["expected"]
        assert len(vertices) == exp["vertexCount"]
        assert len(incidence) == exp["edgeCount"]
        assert sum(len(x) == 2 for x in incidence.values()) == exp["interiorEdgeCount"]
        assert sum(len(x) == 1 for x in incidence.values()) == exp["exteriorEdgeCount"]
        assert len(faces) == exp["faceCount"]
        near(projected/1000000, exp["projectedAreaM2"], "Fixture plan area")
        near(sum(true_areas)/1000000, exp["areaM2"], "Fixture 3D area", "0.00000000051")
    return true_areas, projected, incidence


def chart(model, ids, eave):
    vertices = model["vertices"]
    a, b = (vertices[k] for k in eave)
    assert a[2] == b[2], "Eave is not horizontal"
    axis = 0 if a[0] != b[0] else 1
    other = 1-axis
    assert a[other] == b[other] and a[axis] != b[axis], "Eave not axis aligned"
    direction = 1 if b[axis] > a[axis] else -1
    p = next(vertices[k] for k in ids if vertices[k][other] != a[other])
    inward = 1 if p[other] > a[other] else -1
    run, rise = (p[other]-a[other])*inward, p[2]-a[2]
    factor = F(run*run+rise*rise, run*run)
    points = []
    for key in ids:
        q = vertices[key]
        u, w = F((q[axis]-a[axis])*direction), F((q[other]-a[other])*inward)
        assert w >= 0 and F(q[2]-a[2])*run == w*rise, "Inconsistent surface chart"
        points.append([u, w])
    span = F(abs(b[axis]-a[axis]))
    assert min(p[0] for p in points) == 0 and max(p[0] for p in points) == span
    return points, factor, span


def section(poly, w):
    values = []
    for a, b in zip(poly, poly[1:]+poly[:1]):
        if min(a[1], b[1]) <= w <= max(a[1], b[1]):
            if a[1] == b[1]:
                if w == a[1]:
                    values.extend((a[0], b[0]))
            else:
                values.append(a[0]+(b[0]-a[0])*(w-a[1])/(b[1]-a[1]))
    return (min(values), max(values)) if values else (F(0), F(0))


def section_integral(poly, left, right):
    """Exact horizontal-section integral; no polygon clipping construction."""
    if left >= right:
        return F(0)
    levels = {p[1] for p in poly}
    for a, b in zip(poly, poly[1:]+poly[:1]):
        if a[0] != b[0]:
            for x in (left, right):
                if min(a[0], b[0]) < x < max(a[0], b[0]):
                    levels.add(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]))
    levels = sorted(levels)
    def width(w):
        lo, hi = section(poly, w)
        return max(F(0), min(right, hi)-max(left, lo))
    return sum((hi-lo)*(width(lo)+width(hi))/2
               for lo, hi in zip(levels, levels[1:]))


def maximum_w(poly, left, right):
    # Linear edge equations can attain strip maxima only at vertices or at
    # either physical strip boundary. This includes the whole gross width.
    candidates = [p[1] for p in poly if left <= p[0] <= right]
    for a, b in zip(poly, poly[1:]+poly[:1]):
        if a[0] != b[0]:
            for x in (left, right):
                if min(a[0], b[0]) <= x <= max(a[0], b[0]):
                    candidates.append(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]))
    return max(candidates, default=F(0))


def ceil_fraction(q):
    return -(-q.numerator//q.denominator)


def ceiling_sqrt(q):
    k = isqrt(q.numerator//q.denominator)
    return k if k*k*q.denominator == q.numerator else k+1


def polygon_numeric_area(poly):
    return abs(area2([[dec(x), dec(y)] for x, y in poly]))/2


def check_snapshot(key, snap, fixtures):
    assert snap["kind"] == "CONNECTED_ROOF_DRAFT"
    assert snap["status"] == "DRAFT" and snap["orderExportAllowed"] is False
    assert snap.get("offcutReuseAllowed", False) is False
    original = fixtures.get(key) if key in ORIGINAL_IDS else None
    geo = snap["geometryInput"]; model = geo["model"]
    if original:
        assert model == {"vertices": original["vertices"], "faces": original["faces"]}, "Fixture was substituted"
    areas, plan_area, incidence = check_topology(model, original)
    raw = snap["input"]
    gross_width, working_width = F(raw["grossWidthMm"]), F(raw["workingWidthMm"])
    assert 0 < working_width <= gross_width
    minimum = F(raw["minMm"]) if raw.get("minMm") else F(0)
    maximum = F(raw["maxMm"]) if raw.get("maxMm") else None
    step = F(raw["stepMm"]) if raw.get("stepMm") else None
    assert minimum >= 0 and (step is None or step > 0)
    assert maximum is None or maximum > 0 and maximum >= minimum
    totals = defaultdict(Decimal)
    expected_rows, face_reports, seen = {}, [], set()
    assert len(snap["faces"]) == len(snap["drawings"]) == len(model["faces"])
    for fi, ids in enumerate(model["faces"]):
        face_id = f"F{fi+1}"
        drawing = next(d for d in snap["drawings"] if d["faceId"] == face_id)
        face = next(f for f in snap["faces"] if f["faceId"] == face_id)
        eave = geo["eaves"][fi]
        assert len(incidence[tuple(sorted(eave))]) == 1, "Interior eave"
        poly, factor, span = chart(model, ids, eave)
        scale = dec(factor).sqrt()
        parent_area = area2(poly)/2
        assert parent_area > 0
        near(dec(parent_area)*scale, areas[fi], f"{key}/{face_id} area from two independent paths")
        if "polygonUw" in drawing:
            assert [[rational(x), rational(y)] for x, y in drawing["polygonUw"]] == poly
        if "vScaleSquared" in drawing:
            assert rational(drawing["vScaleSquared"]) == factor
        for actual, p in zip(drawing["coverPolygon"], poly):
            near(actual[0], p[0], "Cover polygon u", "0.0000001")
            near(actual[1], dec(p[1])*scale, "Cover polygon v", "0.0000001")
        assert len(drawing["coverPolygon"]) == len(poly)
        count = 1 if span <= gross_width else 1+ceil_fraction((span-gross_width)/working_width)
        assert len(drawing["sheets"]) == count
        local = defaultdict(Decimal); covered_right = F(0)
        expected_lengths = []
        for j, sheet in enumerate(drawing["sheets"]):
            sheet_id = sheet["id"]
            assert sheet_id not in seen and sheet["faceId"] == face_id
            seen.add(sheet_id)
            assert sheet["sequence"] == j+1
            left, right = j*working_width, j*working_width+gross_width
            maximum_run = maximum_w(poly, left, right)
            square = maximum_run*maximum_run*factor
            assert square > 0 and rational(sheet["requiredLengthSquaredMm2"]) == square
            required = dec(square).sqrt()
            length = max(required, dec(minimum))
            if step:
                k = max(ceiling_sqrt(square/(step*step)), ceil_fraction(minimum/step))
                length = dec(k*step)
            exceeds = maximum is not None and length > dec(maximum)
            assert sheet["exceedsMax"] is exceeds
            near(sheet["origin"]["u"], left, "Sheet origin", "0.0000001")
            assert sheet["origin"]["v"] == 0 and sheet["blank"]["y"] == 0
            near(sheet["widthMm"], gross_width, "Gross sheet width", "0.0000001")
            near(sheet["requiredLengthMm"], required, "Full-strip required length", "0.0000001")
            near(sheet["lengthMm"], length, "Selected length", "0.0000001")
            for field, expected in (("x", left), ("width", gross_width), ("height", length)):
                near(sheet["blank"][field], expected, "Blank "+field, "0.0000001")
            retained = dec(section_integral(poly, left, right))*scale
            lap = dec(section_integral(poly, left, min(right, covered_right)))*scale
            covered_right = min(span, max(covered_right, right))
            gross = dec(gross_width)*length
            geometric_cut = dec(gross_width)*required-retained
            rounding = dec(gross_width)*(length-required)
            expected = dict(retainedAreaMm2=retained, lapAreaMm2=lap,
                            cutAreaMm2=geometric_cut, roundingAreaMm2=rounding)
            for field, value in expected.items():
                near(sheet[field], value, f"{sheet_id}/{field}")
                local[field] += value
            local["grossAreaMm2"] += gross; local["runningLengthMm"] += length
            kept = sheet.get("keptPolygon", sheet["cut_contour"])
            near(polygon_numeric_area(kept), retained, sheet_id+" kept polygon")
            near(polygon_numeric_area(sheet["cut_contour"]), retained, sheet_id+" cut contour")
            near(sum((polygon_numeric_area(p) for p in sheet["overlapPolygons"]), D(0)), lap, sheet_id+" overlap polygons")
            near(sum((polygon_numeric_area(p) for p in sheet["removedPolygons"]), D(0)), geometric_cut+rounding, sheet_id+" removed polygons")
            # The retained contour is contained in both the input face and the
            # physical sheet. Its independently integrated area then proves it
            # is the whole intersection rather than a forged subset.
            for u, v in kept:
                u, w = dec(u), dec(v)/scale
                assert dec(left)-D("0.0000001") <= u <= dec(right)+D("0.0000001")
                assert -D("0.0000001") <= dec(v) <= length+D("0.0000001")
                for a, b in zip(poly, poly[1:]+poly[:1]):
                    determinant = dec(b[0]-a[0])*(w-dec(a[1]))-dec(b[1]-a[1])*(u-dec(a[0]))
                    assert determinant >= -D("0.01"), "Kept contour outside roof"
            expected_rows[sheet_id] = sheet
            expected_lengths.append(str(length))
        assert covered_right == span, "Uncovered trailing strip"
        cover = dec(parent_area)*scale
        local["blankCount"] = D(count)
        local["roofAreaMm2"] = local["coverAreaMm2"] = cover
        local["geometricCutAreaMm2"] = local.pop("cutAreaMm2")
        local["removedAreaMm2"] = local["geometricCutAreaMm2"]+local["roundingAreaMm2"]
        near(local["retainedAreaMm2"], cover+local["lapAreaMm2"], "Face coverage/lap")
        near(local["grossAreaMm2"], cover+local["lapAreaMm2"]+local["removedAreaMm2"], "Face material balance")
        for metric, expected in local.items():
            near(face["metrics"][metric], expected, face_id+"/"+metric)
            totals[metric] += expected
        face_reports.append(dict(faceId=face_id, count=count, areaM2=str(cover/1000000),
                                 requiredAndRoundedLengthsChecked=True, lengthsMm=expected_lengths))
    assert len(snap["schedule"]) == len(expected_rows)
    assert {r["id"] for r in snap["schedule"]} == seen
    assert len({r["id"] for r in snap["schedule"]}) == len(snap["schedule"])
    for row in snap["schedule"]:
        sheet = expected_rows[row["id"]]
        for field in ("faceId", "sequence", "origin", "widthMm", "requiredLengthMm", "lengthMm",
                      "requiredLengthSquaredMm2", "cut_contour", "retainedAreaMm2", "lapAreaMm2", "cuts"):
            assert row[field] == sheet[field], "Schedule/drawing divergence: "+row["id"]+"/"+field
    grouped_ids, grouped_lengths = [], set()
    for group in snap["groups"]:
        assert group["count"] == len(group["ids"]) > 0
        assert group["lengthMm"] not in grouped_lengths, "Duplicate length group"
        grouped_lengths.add(group["lengthMm"])
        for sheet_id in group["ids"]:
            assert expected_rows[sheet_id]["lengthMm"] == group["lengthMm"]
            grouped_ids.append(sheet_id)
    assert len(grouped_ids) == len(seen) and set(grouped_ids) == seen, "Grouped schedule omitted/duplicated sheet"
    for metric, expected in totals.items():
        near(snap["metrics"][metric], expected, key+"/total/"+metric)
    near(totals["roofAreaMm2"], sum(areas), "True 3D total")
    return dict(id=key, classification="MATHEMATICAL_DRAFT_NOT_REAL_ORDER", passed=True,
                originalFixtureMatched=bool(original), connected=True, sharedEdgesOrientationChecked=True,
                planar=True, noProjectedHolesOrOverlaps=True, coverageChecked=True,
                scheduleAndGroupsChecked=True, materialBalanceChecked=True,
                totalAreaM2=str(sum(areas)/1000000), planAreaM2=str(dec(plan_area)/1000000),
                metrics={k: str(v) for k, v in totals.items()}, faces=face_reports)


def main():
    snapshots_path = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE/"snapshots.json"
    snapshots = json.loads(snapshots_path.read_text(encoding="utf-8-sig"))
    assert isinstance(snapshots, dict) and set(ORIGINAL_IDS) <= set(snapshots), "Missing original JSON fixtures"
    fixture_file = json.loads((ROOT/"ROOF_GEOMETRY_ORACLES.json").read_text(encoding="utf-8-sig"))
    fixtures = {r["id"]: r for r in fixture_file["positives"] if r["id"] in ORIGINAL_IDS}
    with localcontext() as context:
        context.prec = 60
        reports = [check_snapshot(key, value, fixtures) for key, value in snapshots.items()]
    report = dict(method="Independent exact integer Newell normals, Fraction separating-axis topology, horizontal-section integrals, full-strip edge maxima, exact squared-root grid selection; Decimal 60-digit areas. No production helpers imported.",
                  numericalComparisonBudget=dict(absoluteMm2="0.00001", relative="0.0000000000002", positionMm="0.0000001", scope="Floating output serialization only, not installation or survey tolerance"),
                  snapshotCount=len(reports), allPassed=True, cases=reports)
    (HERE/"independent-results.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for case in reports:
        print(f"PASS {case['id']}: {case['totalAreaM2']} m2, {case['metrics']['blankCount']} sheets; geometry, full-strip lengths, coverage, balance, groups")
    print(f"Independent oracle: {len(reports)} PASS; output {HERE/'independent-results.json'}")


if __name__ == "__main__":
    main()
