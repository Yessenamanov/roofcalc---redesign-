"""Independent metal oracle. Standard library, no production code imported.

Uses the prior independent Python geometry oracle's exact Fraction sections and
integer topology checks. Metal lengths are found by exhaustive integer search,
not by the production lattice/CRT algorithm. Continuous lengths remain radicals.
The numerical budget applies only to serialized JS floats, never survey limits.
"""
from collections import defaultdict
from decimal import Decimal as D, localcontext
from fractions import Fraction as F
from pathlib import Path
from math import isqrt, lcm
import importlib.util
import json
import sys

sys.dont_write_bytecode = True

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
spec = importlib.util.spec_from_file_location("independent_geometry", HERE.parent/"connected"/"independent-check.py")
geo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)


def ceil_root(square):
    n = isqrt(square.numerator//square.denominator)
    return n if n*n*square.denominator == square.numerator else n+1


def forbidden(value, intervals):
    return any((value > x["fromMm"] or value == x["fromMm"] and x["includeFrom"])
               and (value < x["toMm"] or value == x["toMm"] and x["includeTo"])
               for x in intervals)


def length_reference(square, p):
    """Return smallest explicit length and feasibility, without JS helpers."""
    required = geo.dec(square).sqrt()
    pitch, phase = p["modulePitchMm"], p["modulePhaseMm"]
    known_phase = pitch is not None and phase is not None
    for end in ("lower", "upper"):
        if p[end+"EndPhaseMm"] is not None and p["allow"+end.title()+"Trim"] != "YES" and not known_phase:
            return required, False
    lower = p["lowerEndPhaseMm"]
    if lower is not None and p["allowLowerTrim"] != "YES" and (-phase) % pitch != lower:
        return required, False
    upper = p["upperEndPhaseMm"] if p["allowUpperTrim"] != "YES" else None
    step, origin = p["orderLengthStepMm"], p["orderLengthOriginMm"]
    grid = step is not None and origin is not None
    minimum, maximum = p["minMm"] or 0, p["maxMm"]
    if grid or upper is not None:
        first = max(ceil_root(square), minimum, 1)
        period = lcm(step if grid else 1, pitch if upper is not None else 1)
        last = maximum if maximum is not None else max(first, max((x["toMm"] for x in p["forbiddenIntervals"]), default=0))+period
        for value in range(first, last+1):
            if grid and (value-origin) % step:
                continue
            if upper is not None and (value-phase) % pitch != upper:
                continue
            if not forbidden(value, p["forbiddenIntervals"]):
                return D(value), True
        return required, False
    value = max(required, D(minimum))
    # In a continuous model an excluded lower neighbourhood whose upper edge is
    # included has an infimum, but no smallest feasible length. Do not invent 1mm.
    while forbidden(value, p["forbiddenIntervals"]):
        containing = [x for x in p["forbiddenIntervals"] if forbidden(value, [x])]
        edge = max(x["toMm"] for x in containing)
        if any(x["toMm"] == edge and x["includeTo"] for x in containing):
            return required, False
        value = D(edge)
    return (required, False) if maximum is not None and value > maximum else (value, True)


def check(key, snap, fixtures):
    assert snap["kind"] == "CONNECTED_ROOF_DRAFT" and snap["material"] == "METAL_TILE"
    assert snap["status"] == "DRAFT" and snap["orderExportAllowed"] is False
    assert snap["offcutReuseAllowed"] is False and snap["compoundRowsAllowed"] is False
    model, p = snap["geometryInput"]["model"], snap["materialProfile"]
    original = fixtures.get(key)
    if original:
        assert model == {k: original[k] for k in ("vertices", "faces")}, "Changed source fixture"
    areas, plan, incidence = geo.check_topology(model, original)
    G, W = F(p["grossWidthMm"]), F(p["workingWidthMm"])
    assert 0 < W <= G
    totals, expected_rows, faces, failures = defaultdict(D), {}, [], 0
    for fi, ids in enumerate(model["faces"]):
        fid = f"F{fi+1}"
        drawing = next(x for x in snap["drawings"] if x["faceId"] == fid)
        face = next(x for x in snap["faces"] if x["faceId"] == fid)
        poly, factor, span = geo.chart(model, ids, snap["geometryInput"]["eaves"][fi])
        scale = geo.dec(factor).sqrt()
        count = 1 if span <= G else 1+geo.ceil_fraction((span-G)/W)
        assert len(drawing["sheets"]) == count
        assert len(poly) == len(drawing["coverPolygon"])
        for point, actual in zip(poly, drawing["coverPolygon"]):
            geo.near(actual[0], point[0], "Cover u")
            geo.near(actual[1], geo.dec(point[1])*scale, "Cover v")
        local, covered_right, lengths = defaultdict(D), F(0), []
        for j, sheet in enumerate(drawing["sheets"]):
            sid = sheet["id"]
            assert sid not in expected_rows
            left, right = j*W, j*W+G
            maximum = geo.maximum_w(poly, left, right)
            square = maximum*maximum*factor
            required = geo.dec(square).sqrt()
            length, feasible = length_reference(square, p)
            assert geo.rational(sheet["requiredLengthSquaredMm2"]) == square
            geo.near(sheet["requiredLengthMm"], required, sid+" full-strip maximum", "0.0000001")
            geo.near(sheet["lengthMm"], length, sid+" independent length search", "0.0000001")
            for name, value in (("x", left), ("y", 0), ("width", G), ("height", length)):
                geo.near(sheet["blank"][name], value, sid+" blank "+name)
            geo.near(sheet["origin"]["u"], left, sid+" origin")
            assert sheet["sequence"] == j+1 and sheet["origin"]["v"] == 0
            retained = geo.dec(geo.section_integral(poly, left, right))*scale
            lap = geo.dec(geo.section_integral(poly, left, min(right, covered_right)))*scale
            covered_right = min(span, max(covered_right, right))
            cut = geo.dec(G)*required-retained
            rounding = geo.dec(G)*(length-required)
            for name, value in (("retainedAreaMm2", retained), ("lapAreaMm2", lap), ("cutAreaMm2", cut), ("roundingAreaMm2", rounding)):
                geo.near(sheet[name], value, sid+" "+name)
            geo.near(geo.polygon_numeric_area(sheet["keptPolygon"]), retained, sid+" retained contour")
            assert sheet["keptPolygon"] == sheet["cut_contour"]
            geo.near(sum((geo.polygon_numeric_area(x) for x in sheet["removedPolygons"]), D(0)), cut+rounding, sid+" removed polygons")
            geo.near(sum((geo.polygon_numeric_area(x) for x in sheet["overlapPolygons"]), D(0)), lap, sid+" overlap polygons")
            for u, v in sheet["keptPolygon"]:
                u, v = geo.dec(u), geo.dec(v)
                assert geo.dec(left)-D("1e-7") <= u <= geo.dec(right)+D("1e-7")
                assert -D("1e-7") <= v <= length+D("1e-7")
                w = v/scale
                for a, b in zip(poly, poly[1:]+poly[:1]):
                    cross = geo.dec(b[0]-a[0])*(w-geo.dec(a[1]))-geo.dec(b[1]-a[1])*(u-geo.dec(a[0]))
                    assert cross >= -D("0.01"), "Contour outside roof"
            phase, pitch = p["modulePhaseMm"], p["modulePitchMm"]
            lines = [] if phase is None or pitch is None else list(range(phase, int(length)+1, pitch))
            assert sheet["moduleLinesMm"] == lines and sheet["phaseAnchor"] == "EAVE"
            # Explicit prohibition of geometric upper/diagonal trimming is a
            # separate failure from the lattice length-selection result.
            if p["allowUpperTrim"] == "NO" and any(c["edge"] in ("TOP", "DIAGONAL") for c in sheet["cuts"]):
                feasible = False
            assert sheet["lengthRulesPassed"] is feasible, sid+" feasibility"
            failures += not feasible
            expected_rows[sid] = sheet
            lengths.append(str(length))
            for name, value in dict(blankCount=1,runningLengthMm=length,grossAreaMm2=geo.dec(G)*length,
                                    retainedAreaMm2=retained,lapAreaMm2=lap,geometricCutAreaMm2=cut,
                                    roundingAreaMm2=rounding,removedAreaMm2=cut+rounding).items():
                local[name] += value
        assert covered_right == span, "Uncovered edge"
        cover = geo.dec(geo.area2(poly)/2)*scale
        geo.near(cover, areas[fi], "3D area independent of chart")
        local["roofAreaMm2"] = local["coverAreaMm2"] = cover
        geo.near(local["retainedAreaMm2"], cover+local["lapAreaMm2"], "No holes / no unaccounted double count")
        geo.near(local["grossAreaMm2"], cover+local["lapAreaMm2"]+local["removedAreaMm2"], "Full material balance")
        for name, value in local.items():
            geo.near(face["metrics"][name], value, fid+" "+name)
            totals[name] += value
        faces.append(dict(faceId=fid, count=count, lengthsMm=lengths))
    assert len(snap["schedule"]) == len(expected_rows)
    assert len({x["id"] for x in snap["schedule"]}) == len(expected_rows)
    for row in snap["schedule"]:
        sheet = expected_rows[row["id"]]
        for field in ("faceId", "sequence", "origin", "widthMm", "requiredLengthMm", "lengthMm", "requiredLengthSquaredMm2", "cut_contour", "retainedAreaMm2", "lapAreaMm2", "cuts", "moduleLinesMm", "lengthRulesPassed"):
            assert row[field] == sheet[field], "Schedule/SVG data divergence: "+field
        expected_sequence = len(next(d["sheets"] for d in snap["drawings"] if d["faceId"] == row["faceId"]))+1-row["sequence"] if p["installationDirection"] == "RIGHT_TO_LEFT" else row["sequence"]
        assert row["installationSequence"] == expected_sequence
    grouped = []
    for group in snap["groups"]:
        assert group["count"] == len(group["ids"]) > 0
        for sid in group["ids"]:
            assert expected_rows[sid]["lengthMm"] == group["lengthMm"]
            grouped.append(sid)
    assert len(grouped) == len(expected_rows) and set(grouped) == set(expected_rows)
    for name, value in totals.items():
        geo.near(snap["metrics"][name], value, key+" total "+name)
    assert snap["factoryStatus"] == ("EXPLICIT_LENGTH_RULES_FAILED" if failures else "UNVERIFIED_PROFILE")
    if key.startswith("LENGTH_"):
        assert all(x["lengthMm"] == 810 for x in snap["schedule"])
    return dict(id=key, passed=True, originalFixtureMatched=bool(original), independentGeometry=True,
                noHolesOrUnaccountedOverlap=True, materialBalance=True, exhaustiveLengthSearch=True,
                phaseAndEndConstraints=True, failedSheets=failures, areaM2=str(sum(areas)/1000000), faces=faces)


def main():
    path = Path(sys.argv[1]) if len(sys.argv)>1 else HERE/"snapshots.json"
    snapshots = json.loads(path.read_text(encoding="utf-8-sig"))
    fixtures = {x["id"]:x for x in json.loads((ROOT/"ROOF_GEOMETRY_ORACLES.json").read_text(encoding="utf-8-sig"))["positives"] if x["id"] in geo.ORIGINAL_IDS}
    assert set(geo.ORIGINAL_IDS) <= set(snapshots)
    with localcontext() as ctx:
        ctx.prec = 60
        cases = [check(key, snap, fixtures) for key, snap in snapshots.items()]
    report = dict(allPassed=True,snapshotCount=len(cases),method="Independent Python integer topology, exact Fraction chart/integrals/full-strip maxima, Decimal 60-digit balance; exhaustive integer length scan and explicit modular phase checks. No production module imported.",
                  numericalComparisonBudget=dict(absoluteMm2="0.00001",relative="0.0000000000002",scope="JS float serialization only"),cases=cases)
    (HERE/"independent-results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    for case in cases:
        print(f"PASS {case['id']}: {case['areaM2']} m2; geometry, lengths, phase, balance; {case['failedSheets']} correctly diagnosed sheets")
    print(f"Independent metal oracle: {len(cases)} PASS")


if __name__ == "__main__":
    main()
