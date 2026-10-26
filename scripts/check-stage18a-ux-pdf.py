"""All-page bounds/IDs/data checks and raster evidence, without fixed pagination."""
from pathlib import Path
import re,json,subprocess,hashlib
import xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageChops,ImageDraw
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage18a-ux-corrective'
s=json.loads((OUT/'browser/snapshot.json').read_text('utf-8'))
ids=[i for r in s['schedule'] for i in [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[o['id'] for o in r['cutOperations']]]]
assert len(ids)==252
note='Расчёт по контуру скатов без добавленных свесов и отступов'
reports=[];texts_by_variant=[];paths_by_variant=[]
for variant in ['color','grayscale']:
    path=OUT/f'S11-{variant}.pdf'; reader=PdfReader(path)
    texts=[p.extract_text() or '' for p in reader.pages];compact=lambda t:re.sub(r'\s+','',''.join(t))
    assert all(i in compact(texts) for i in ids),[i for i in ids if i not in compact(texts)]
    assert compact(note) in compact(texts[0]); assert '38' in texts[0] and '6000' in compact(texts[0])
    main=[i for i,t in enumerate(texts) if 'Раскрой исходного листа' in t];assert len(main)==38
    selected=next(i for i in main if 'выбран на экране' in texts[i]);assert 'F2-04' in texts[selected]
    assert not any(i in texts[selected] for i in ['F2-04-C1','F2-04-O1'])
    assert all(x in compact(texts[selected]) for x in ['3500,179','4242,641','3765,344','700мм','1150мм'])
    assert '7,359' in texts[selected] and '4250' in compact(texts[selected])
    assert all('DRAFT' in t and 'не проверено для заказа' in t.lower() for t in texts)
    assert all(len(t)>120 for t in texts),'empty/orphan page'
    bounds=[];minimum=100;vector_paths=[]
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
            chars=[c for c in page.chars if c['text'].strip()]
            sizes=[c['size'] if c['upright'] else c['width'] for c in chars];minimum=min(minimum,min(sizes))
            assert min(sizes)>=7.99,(variant,i+1,min(sizes))
            for word in page.extract_words():
                assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(variant,i+1,word)
            vector_paths.append([c.get('pts') for c in page.curves])
            bounds.append({'page':i+1,'minimumFontPt':min(sizes),'textChars':len(chars)})
    texts_by_variant.append(texts);paths_by_variant.append(vector_paths)
    render=OUT/'pdf-render'/variant;render.mkdir(parents=True,exist_ok=True)
    subprocess.run(['pdftoppm','-r','60','-png',str(path),str(render/'page')],check=True,capture_output=True)
    pages=sorted(render.glob('page-*.png'));assert len(pages)==len(texts)
    max_chroma=0
    for img in pages:
        if variant=='grayscale':
            with Image.open(img) as im:
                r,g,b=im.convert('RGB').split();spread=max(ImageChops.difference(r,g).getextrema()[1],ImageChops.difference(g,b).getextrema()[1]);max_chroma=max(max_chroma,spread);assert spread<=2,(img,spread)
    for start in range(0,len(pages),12):
        batch=pages[start:start+12];canvas=Image.new('RGB',(1800,420*((len(batch)+2)//3)),'#e1e7eb');draw=ImageDraw.Draw(canvas)
        for j,img in enumerate(batch):
            with Image.open(img) as im:
                thumb=ImageOps.contain(im.convert('RGB'),(580,385));canvas.paste(thumb,((j%3)*600+(600-thumb.width)//2,(j//3)*420+5))
            draw.text(((j%3)*600+12,(j//3)*420+392),f'{variant} / page {start+j+1}',fill='black')
        canvas.save(render/f'contact-{start//12+1}.jpg',quality=90)
    for num,name in [(1,'purchase'),(2,'plan'),(selected+1,'F2-04'),(len(main)+8,'technical-first')]:
        subprocess.run(['pdftoppm','-f',str(num),'-l',str(num),'-r','120','-singlefile','-png',str(path),str(render/name)],check=True,capture_output=True)
    reports.append({'variant':variant,'pages':len(texts),'physicalIDs':len(ids),'mainDiagrams':len(main),'selectedPage':selected+1,'minimumFontPt':minimum,'maxChroma':max_chroma,'bounds':bounds,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
assert texts_by_variant[0]==texts_by_variant[1],'color/grayscale text mismatch'
assert paths_by_variant[0]==paths_by_variant[1],'color/grayscale geometry mismatch'
svgs=[]
for p in (OUT/'browser').glob('*.svg'):
    tree=ET.parse(p);assert tree.getroot().tag.endswith('svg');svgs.append(p.name)
result={'status':'PASS','pdf':reports,'sameText':True,'sameVectorGeometry':True,'allTextWithinPaper':True,'svgXML':svgs}
(OUT/'pdf-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({**result,'pdf':[{k:v for k,v in r.items() if k!='bounds'} for r in reports]},ensure_ascii=False))
