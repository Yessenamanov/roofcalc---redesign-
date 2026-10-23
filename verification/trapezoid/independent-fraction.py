"""Independent horizontal-section oracle, no JS generator/clipper is imported."""
from fractions import Fraction as F
from pathlib import Path
import json

folder = Path(__file__).parent
snapshot = json.loads((folder / 'oracle-snapshot.json').read_text(encoding='utf-8'))
fixture = json.loads((folder.parent.parent / 'ROOF_GEOMETRY_ORACLES.json').read_text(encoding='utf-8'))
points = next(x for x in fixture['positives'] if x['id'] == 'S04')['input']['verticesUvMm']
B, H, X, T = F(points[1][0]), F(points[2][1]), F(points[3][0]), F(points[2][0]-points[3][0])
G, W = F(1150), F(1100)

def retained_area(a, b):
    # At height y, roof occupies [X*y/H, B-(B-X-T)*y/H].
    # Split the integral where either roof side crosses either blank side.
    levels = {F(0), H}
    for edge in (a, b):
        if X:
            levels.add(H*edge/X)
        if B-X-T:
            levels.add(H*(B-edge)/(B-X-T))
    levels = sorted(y for y in levels if 0 <= y <= H)
    def width(y):
        return max(F(0), min(b, B-(B-X-T)*y/H)-max(a, X*y/H))
    return sum((high-low)*(width(low)+width(high))/2 for low, high in zip(levels, levels[1:]))

lengths = [F(4000)]*5 + [F(2000)]
areas = [retained_area(i*W, i*W+G) for i in range(6)]
cover = (B+T)*H/2
retained = sum(areas)
gross = sum(G*length for length in lengths)
lap = retained-cover
cut = gross-retained
assert areas == [3600000, 4600000, 4600000, 4600000, 3995000, 500000]
assert gross == cover+lap+cut == 25300000
expected = dict(coverAreaMm2=cover, grossAreaMm2=gross, retainedAreaMm2=retained,
                lapAreaMm2=lap, geometricCutAreaMm2=cut, runningLengthMm=sum(lengths), roundingAreaMm2=F(0))
for key, value in expected.items():
    assert F(str(snapshot['metrics'][key])) == value, key
for row, required, area in zip(snapshot['schedule'], lengths, areas):
    assert F(row['lengthExact']['n'])/F(row['lengthExact']['d']) == required
    assert F(str(row['retainedAreaMm2'])) == area
# Center of the roof-intersecting last strip is5750:1000 mm, but needs2000.
center_length = H*(B-F(5750))/(B-X-T)
gap = (F(2000)-center_length)**2/8
assert center_length == 1000 and gap == 125000
report = {'method': 'Fraction horizontal-section integral; independent of strip clipper and output ledger',
          'retainedPerSheetM2': [str(a/1000000) for a in areas],
          'values': {key: str(value) for key, value in expected.items()},
          'centerOnlyMissingAreaMm2': str(gap), 'balanceExact': True, 'snapshotMatches': True}
(folder/'independent-fraction.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2))
