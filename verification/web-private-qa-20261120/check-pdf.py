from pathlib import Path
import json
import hashlib
import pymupdf

root = Path(__file__).parent
results = []
for name in ('S19-1440.pdf', 'S19-390.pdf'):
    path = root / name
    with pymupdf.open(path) as doc:
        text = ' '.join(' '.join(page.get_text().split()) for page in doc)
        assert not doc.is_repaired and len(doc) > 0
        assert 'Сначала проверьте актуальность' not in text
        for value in ('22', '132', '151,8', 'Учебный пример'):
            assert value.casefold() in text.casefold(), (name, value, ascii(text[:800]))
        for index in sorted({0, len(doc) - 1}):
            doc[index].get_pixmap(matrix=pymupdf.Matrix(1, 1), alpha=False).save(root / f'{path.stem}-p{index + 1}.png')
        results.append(dict(file=name, sha256=hashlib.sha256(path.read_bytes()).hexdigest(), pages=len(doc), pageSizes=[list(page.rect)[2:] for page in doc], rotations=[page.rotation for page in doc], reopened=True, requiredText=True, example=True))
(root / 'pdf-results.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(results, ensure_ascii=True))
