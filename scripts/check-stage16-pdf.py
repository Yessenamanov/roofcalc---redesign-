"""Measure the actual Chrome PDF text and preserve every physical print ID."""
from pathlib import Path
import json, re, subprocess, hashlib
from pypdf import PdfReader
import pdfplumber
from PIL import Image, ImageOps, ImageDraw

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage16'
expected = json.loads((out / 'before.json').read_text('utf-8'))
reports = []
before_reports = []
for name in ['s19', 'extreme-edge']:
    with pdfplumber.open(out / ('before-' + name + '.pdf')) as pdf:
        minimums = [round(min(c['size'] for c in page.chars if c['text'].strip()), 4) for page in pdf.pages]
        before_reports.append({'name': 'before-' + name + '.pdf', 'pages': len(pdf.pages), 'minimumFontPt': min(minimums), 'minimumFontByPagePt': minimums})
for name, snapshot_key in [('s19', 'snapshot'), ('extreme-edge', 'edgeSnapshot')]:
    snapshot = expected[snapshot_key]
    path = out / ('after-' + name + '.pdf')
    reader = PdfReader(path)
    texts = [p.extract_text() or '' for p in reader.pages]
    joined = '\n'.join(texts)
    compact = re.sub(r'\s+', '', joined)
    for i, (page, text) in enumerate(zip(reader.pages, texts)):
        assert abs(float(page.mediabox.width) - 841.89) < 1, (name, i, 'not A4 landscape')
        assert abs(float(page.mediabox.height) - 595.28) < 1, (name, i, 'not A4 landscape')
        assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower(), (name, i, 'missing page warning')
    ids = []
    for row in snapshot['schedule']:
        ids.extend([row['id'], row['sourceBlank']['id']])
        ids.extend(item['id'] for item in row['cutOperations'] + row['offcuts'])
    # Source IDs are in representative cut panels; every individual source ID
    # must also remain in the complete print record.
    for physical_id in ids:
        assert physical_id in compact, (name, physical_id, 'physical ID missing from PDF')
    assert 'Предварительная закупочная ведомость' in texts[0]
    assert str(snapshot['metrics']['blankCount']) + 'исходныхлистовпо6000мм' in re.sub(r'\s+', '', texts[0])
    assert 'Заказный экспорт запрещён' in joined
    if name == 's19':
        for token in ['132', '151,8', '5000', '5840']:
            assert token in re.sub(r'\s+', '', texts[0]), (name, token, 'purchase summary missing')
        assert '9,048105' in compact and '160' in compact and '1000' in compact
    else:
        assert '50,000001' in compact and '0,000001' in compact
        assert 'крепления и монтажа' in joined
    minimums = []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            chars = [c for c in page.chars if c['text'].strip()]
            assert chars, (name, i, 'blank page')
            minimum = min(c['size'] for c in chars)
            minimums.append(round(minimum, 4))
            assert minimum >= 7.99, (name, i + 1, minimum, 'font below 8 pt')
            for word in page.extract_words():
                assert word['x0'] >= 8 and word['x1'] <= page.width - 8 and word['top'] >= 5 and word['bottom'] <= page.height - 5, (name, i + 1, word, 'outside paper')
    render_dir = out / 'pdf-render' / name / hashlib.sha256(path.read_bytes()).hexdigest()[:12]
    render_dir.mkdir(parents=True, exist_ok=True)
    for grayscale in [False, True]:
        prefix = render_dir / ('gray' if grayscale else 'color')
        args = ['pdftoppm', '-r', '96', '-png']
        if grayscale:
            args.append('-gray')
        subprocess.run(args + [str(path), str(prefix)], check=True, capture_output=True)
    pages = sorted(render_dir.glob('color-*.png'))
    for start in range(0, len(pages), 8):
        batch = pages[start:start + 8]
        canvas = Image.new('RGB', (1200, 450 * ((len(batch) + 1) // 2)), '#e6eaed')
        for j, image_path in enumerate(batch):
            with Image.open(image_path) as image:
                thumb = ImageOps.contain(image.convert('RGB'), (580, 410))
                tile = Image.new('RGB', (600, 450), '#e6eaed')
                tile.paste(thumb, ((600 - thumb.width) // 2, 8))
                ImageDraw.Draw(tile).text((12, 428), f'{name} / {start + j + 1}', fill='black')
                canvas.paste(tile, ((j % 2) * 600, (j // 2) * 450))
        canvas.save(render_dir / f'contact-{start // 8 + 1}.jpg')
    reports.append({'name': path.name, 'pages': len(texts), 'minimumFontPt': min(minimums), 'minimumFontByPagePt': minimums, 'physicalIdsChecked': len(ids), 'allIdsPresent': True, 'A4Landscape': True, 'statusEveryPage': True, 'wordsWithinPaper': True, 'colorAndGrayscaleRendered': len(pages)})

result = {'status': 'PASS', 'before': before_reports, 'cases': reports, 'renderDpi': 96, 'note': 'PDF points measured from actual glyphs; 96dpi renders correspond to CSS 100% page size.'}
(out / 'pdf-results.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps(result, ensure_ascii=False))
