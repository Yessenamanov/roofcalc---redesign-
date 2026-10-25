"""Measure every page/glyph, preserve physical IDs, and render complete color/gray sets."""
from pathlib import Path
import hashlib, json, re, subprocess
import pdfplumber
from pypdf import PdfReader
from PIL import Image, ImageOps, ImageDraw

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage16-pdf-typography'
reports = []
for path in sorted(out.glob('*.pdf')):
    name = path.stem; after = name.startswith('after-')
    expected = json.loads((out / (name + '-expected.json')).read_text('utf-8'))
    snapshot = expected['snapshot']; reader = PdfReader(path)
    texts = [p.extract_text() or '' for p in reader.pages]; joined = '\n'.join(texts); compact = re.sub(r'\s+', '', joined)
    ids = []
    for row in snapshot['schedule']:
        ids.append(row['id'])
        if 'sourceBlank' in row: ids.append(row['sourceBlank']['id'])
        ids.extend(item['id'] for item in row.get('cutOperations', []) + row.get('offcuts', []) if 'id' in item)
        ids.extend(item['id'] for item in row.get('cuts', []) if 'id' in item)
    ids.extend(joint['id'] for joint in snapshot.get('joints', []))
    for identity in ids: assert identity in compact, (name, identity, 'missing physical ID')
    assert snapshot['orderExportAllowed'] is False and 'Заказный экспорт запрещён' in joined
    assert 'Листы изготавливаются под указанные длины' not in joined
    assert '22исходныхлистов' not in compact and '4исходныхлистов' not in compact
    if name.endswith('s19-cut'):
        assert 'Предварительный расчёт листов под размер' in joined
        assert 'Возможность изготовления указанных длин необходимо подтвердить у производителя' in joined
        assert '22листаподразмер' in compact
    if name.endswith('s19-standard'):
        assert '22исходныхлистапо6000мм' in compact
        assert snapshot['metrics']['blankCount'] == 22 and snapshot['metrics']['runningLengthMm'] == 132000 and snapshot['metrics']['grossAreaMm2'] == 151800000
    if name == 'after-edge-cut':
        for face in [1, 2]:
            pages = [text for text in texts if 'Подписи к схеме · Развёртка · Скат '+str(face) in text]
            assert len(pages) == 1 and 'F'+str(face)+'-02' in pages[0], (name, face, 'legend title orphaned from row')
    for i, (page, text) in enumerate(zip(reader.pages, texts)):
        assert abs(float(page.mediabox.width) - 841.89) < 1 and abs(float(page.mediabox.height) - 595.28) < 1
        assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower(), (name, i + 1)
    minima, small = [], []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            chars = [c for c in page.chars if c['text'].strip()]; assert chars, (name, i + 1, 'blank page')
            minima.append(round(min(c['size'] for c in chars), 6))
            small.extend({'page': i + 1, 'text': w['text'], 'sizePt': round(w['size'], 6)} for w in page.extract_words(extra_attrs=['size']) if w['size'] < 7.99)
            for word in page.extract_words():
                assert word['x0'] >= 8 and word['x1'] <= page.width - 8 and word['top'] >= 5 and word['bottom'] <= page.height - 5, (name, i + 1, word, 'outside paper')
    if after: assert min(minima) >= 7.99 and not small, (name, min(minima), small[:5])
    report = {'name': name, 'pages': len(texts), 'minimumFontPt': min(minima), 'minimumFontByPagePt': minima, 'below8ptWords': small, 'physicalIdsChecked': len(ids), 'sheetIds': len(snapshot['schedule']), 'jointIds': len(snapshot.get('joints', [])), 'allIdsPresent': True, 'statusEveryPage': True, 'insidePaper': True, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    if after:
        render = out / 'pdf-render' / name / report['sha256'][:12]; render.mkdir(parents=True, exist_ok=True)
        for grayscale in [False, True]:
            prefix = render / ('gray' if grayscale else 'color')
            subprocess.run(['pdftoppm', '-r', '96', '-png', *(['-gray'] if grayscale else []), str(path), str(prefix)], check=True, capture_output=True)
            pages = sorted(render.glob(prefix.name + '-*.png'))
            assert len(pages) == len(texts)
            for start in range(0, len(pages), 6):
                batch = pages[start:start + 6]; canvas = Image.new('RGB', (1200, 450 * ((len(batch) + 1) // 2)), '#e6eaed')
                for j, image_path in enumerate(batch):
                    with Image.open(image_path) as image:
                        thumb = ImageOps.contain(image.convert('RGB'), (580, 410)); canvas.paste(thumb, ((j % 2) * 600 + (600 - thumb.width) // 2, (j // 2) * 450 + 8))
                    ImageDraw.Draw(canvas).text(((j % 2) * 600 + 12, (j // 2) * 450 + 428), f'{name} / {start + j + 1} / {prefix.name}', fill='black')
                canvas.save(render / f'{prefix.name}-contact-{start // 6 + 1}.jpg')
        report['allPagesRenderedColorAndGray'] = True; report['renderDirectory'] = render.relative_to(out).as_posix()
    reports.append(report)
by_name = {r['name']: r for r in reports}
assert by_name['before-s19-cut']['minimumFontPt'] < 7.99
assert by_name['after-s19-standard']['minimumFontByPagePt'] == by_name['before-s19-standard']['minimumFontByPagePt']
result = {'status': 'PASS', 'allCandidatePagesAtLeastNominal8pt': True, 'cases': reports, 'renderDpi': 96, 'note': 'Minimum7.995pt is Chrome rounding of nominal8pt page footer; normalized SVG labels target8.55pt.'}
(out / 'pdf-results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'status': 'PASS', 'cases': [{'name': r['name'], 'pages': r['pages'], 'minimumFontPt': r['minimumFontPt'], 'physicalIdsChecked': r['physicalIdsChecked']} for r in reports]}, ensure_ascii=False))
