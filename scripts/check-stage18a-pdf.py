"""All-page PDF text/layout/grayscale checks and PNG renders; standalone SVG XML."""
from pathlib import Path
import re,json,hashlib,subprocess
import xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageChops,ImageDraw
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18a'
s=json.loads((OUT/'browser/snapshot.json').read_text('utf-8'))
ids=[id for r in s['schedule'] for id in [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[o['id'] for o in r['cutOperations']]]]
xml=[]
for path in (OUT/'browser').glob('*.svg'):
    tree=ET.parse(path);assert tree.getroot().tag.endswith('svg')
    assert tree.findall('.//{http://www.w3.org/2000/svg}polygon')
    xml.append({'file':path.name,'status':'PASS','sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
reports=[]
for path in [OUT/'S11-color.pdf',OUT/'S11-grayscale.pdf']:
    reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages];text=''.join(texts);compact=re.sub(r'\s+','',''.join(texts))
    assert len(texts)==44,(path.name,len(texts))
    assert all(id in compact for id in ids),[id for id in ids if id not in compact]
    assert 'F2-04' in texts[6] and 'выбран на экране' in texts[6]
    assert len([t for t in texts if 'Раскрой исходного листа' in t])==38
    for t in texts:assert 'не проверено для заказа' in t.lower() and len(t)>250
    assert '≈' in texts[6] and all(name in texts[6] for name in ['A:','B:','C:'])
    minimum=100
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
            chars=[c for c in page.chars if c['text'].strip()]
            # pdfminer reports rotated glyph advance as `size`; its orthogonal
            # width is the actual font height for our 90-degree dimension labels.
            sizes=[c['size'] if c['upright'] else c['width'] for c in chars];minimum=min(minimum,min(sizes))
            assert min(sizes)>=7.99,(path.name,i,min(sizes))
            for w in page.extract_words():assert w['x0']>=8 and w['x1']<=page.width-8 and w['top']>=5 and w['bottom']<=page.height-5,(path.name,i,w)
    render=OUT/'pdf-render'/path.stem;render.mkdir(parents=True,exist_ok=True)
    subprocess.run(['pdftoppm','-r','100','-png',str(path),str(render/'page')],check=True,capture_output=True)
    pages=sorted(render.glob('page-*.png'));assert len(pages)==44
    max_chroma=0
    for image in pages:
        with Image.open(image) as im:
            if 'grayscale' in path.stem:
                r,g,b=im.convert('RGB').split();spread=max(ImageChops.difference(r,g).getextrema()[1],ImageChops.difference(g,b).getextrema()[1]);max_chroma=max(max_chroma,spread)
                assert spread<=2,(image.name,spread)
    for start in range(0,len(pages),12):
        batch=pages[start:start+12];canvas=Image.new('RGB',(1800,440*((len(batch)+2)//3)),'#e1e7eb');draw=ImageDraw.Draw(canvas)
        for j,img in enumerate(batch):
            with Image.open(img) as im:
                thumb=ImageOps.contain(im.convert('RGB'),(580,410));canvas.paste(thumb,((j%3)*600+(600-thumb.width)//2,(j//3)*440+5))
            draw.text(((j%3)*600+12,(j//3)*440+418),f'{path.stem} / page {start+j+1}',fill='black')
        canvas.save(render/f'contact-{start//12+1}.jpg',quality=90)
    reports.append({'file':path.name,'status':'PASS','pages':44,'allPhysicalIDs':len(ids),'minimumFontPt':minimum,'noOrphanSourcePages':True,'paper':'A4 landscape','allTextInsidePaper':True,'maxPixelChroma':max_chroma if 'grayscale' in path.stem else None,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
(OUT/'pdf-results.json').write_text(json.dumps({'status':'PASS','svg':xml,'pdf':reports},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(reports,ensure_ascii=False))
