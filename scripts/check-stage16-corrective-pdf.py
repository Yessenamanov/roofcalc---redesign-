"""Check all final PDF text/IDs and explicitly distinguish an inherited font gap."""
from pathlib import Path
import hashlib, json, re, subprocess
import pdfplumber
from pypdf import PdfReader

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage16-main-corrective'
cases = []
for name in ['s19-standard', 'extreme-edge-standard', 's19-cut-to-size', 'before-cut-to-size']:
    path = out / (name + '.pdf')
    expected = json.loads((out / (name + '-expected.json')).read_text('utf-8'))
    snapshot = expected['snapshot']; reader = PdfReader(path)
    texts = [page.extract_text() or '' for page in reader.pages]
    text = '\n'.join(texts); compact = re.sub(r'\s+', '', text)
    ids = []
    for row in snapshot['schedule']:
        ids.append(row['id'])
        if 'sourceBlank' in row: ids.append(row['sourceBlank']['id'])
        for item in row.get('cutOperations', []) + row.get('offcuts', []): ids.append(item['id'])
    for physical_id in ids: assert physical_id in compact, (name, physical_id)
    for i, (page, page_text) in enumerate(zip(reader.pages, texts)):
        assert abs(float(page.mediabox.width) - 841.89) < 1 and abs(float(page.mediabox.height) - 595.28) < 1
        assert 'Предварительный расчёт' in page_text and 'не проверено для заказа' in page_text.lower(), (name, i + 1)
    assert snapshot['orderExportAllowed'] is False
    assert 'Заказный экспорт запрещён' in text
    if name == 'before-cut-to-size':
        assert 'Листы изготавливаются под указанные длины' in text
    else:
        assert 'Листы изготавливаются под указанные длины' not in text
        assert '22исходныхлистов' not in compact and '4исходныхлистов' not in compact
    if name == 's19-standard': assert '22исходныхлистапо6000мм' in re.sub(r'\s+', '', texts[0])
    if name == 'extreme-edge-standard': assert '4исходныхлистапо6000мм' in re.sub(r'\s+', '', texts[0])
    if name == 's19-cut-to-size':
        assert 'Предварительный расчёт листов под размер' in text
        assert 'Возможность изготовления указанных длин необходимо подтвердить у производителя' in text
        assert '22листаподразмер' in re.sub(r'\s+', '', texts[0])
    minima, small = [], []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            chars = [c for c in page.chars if c['text'].strip()]
            minima.append(round(min(c['size'] for c in chars), 6))
            words = page.extract_words(extra_attrs=['size'])
            small.extend({'page': i + 1, 'text': w['text'], 'sizePt': round(w['size'], 6)} for w in words if w['size'] < 7.99)
            for word in words:
                assert word['x0'] >= 8 and word['x1'] <= page.width - 8 and word['top'] >= 5 and word['bottom'] <= page.height - 5, (name, i + 1, word)
    if 'standard' in name: assert min(minima) >= 7.99, (name, min(minima))
    render_dir = out / 'pdf-render' / name
    render_dir.mkdir(parents=True, exist_ok=True)
    for grayscale in [False, True]:
        subprocess.run(['pdftoppm', '-f', '1', '-singlefile', '-r', '96', '-png', *(['-gray'] if grayscale else []), str(path), str(render_dir / ('first-gray' if grayscale else 'first-color'))], check=True, capture_output=True)
    if name == 's19-cut-to-size':
        subprocess.run(['pdftoppm', '-f', '6', '-singlefile', '-r', '96', '-png', str(path), str(render_dir / 'face2-existing-font-gap')], check=True, capture_output=True)
    cases.append({'name': name, 'pages': len(texts), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'minimumFontPt': min(minima), 'minimumFontByPagePt': minima, 'physicalIdsChecked': len(ids), 'allIdsPresent': True, 'statusEveryPage': True, 'wordsWithinPaper': True, 'below8ptWords': small})
before = next(c for c in cases if c['name'] == 'before-cut-to-size')
after = next(c for c in cases if c['name'] == 's19-cut-to-size')
assert before['minimumFontByPagePt'] == after['minimumFontByPagePt']
assert before['below8ptWords'] == after['below8ptWords']
assert json.loads((out / 'before-cut-to-size-expected.json').read_text('utf-8')) == json.loads((out / 's19-cut-to-size-expected.json').read_text('utf-8'))
gap = {'scope': 'CUT_TO_SIZE diagram labels on pages 5–6', 'minimumPt': after['minimumFontPt'], 'presentInBaseline': True, 'unchangedByCorrective': True, 'fixed': False, 'reason': 'OWNER GO limits source edits to copy, declension and reproduced 200% clipping; print typography extension requires owner decision.'}
result = {'status': 'CORRECTIVE_CHECKS_PASS / EXISTING_PDF_FONT_GATE_OPEN', 'newCopyAndDeclensionPass': True, 'idsAndDimensionsPreserved': True, 'standard6mFontFloorPass': True, 'allPdfTextAtLeast8pt': False, 'baselineGap': gap, 'cases': cases}
(out / 'pdf-results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({k: v for k, v in result.items() if k != 'cases'}, ensure_ascii=False))
