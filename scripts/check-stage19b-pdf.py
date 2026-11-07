"""Strict XML, real PDF text/font/page bounds, grayscale and all sheet/removal IDs."""
from pathlib import Path
import json,re,subprocess,hashlib,sys,xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageChops,ImageDraw
OUT=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'verification/stage19b';physical=json.loads((OUT/'S20-M1-physical.json').read_text('utf-8'))
ids=[i for r in physical['rows'] for i in [r['sheetID'],*[q['id'] for q in r['removed']]]]
compact=lambda t:re.sub(r'\s+','',''.join(t))
reports=[];texts_by_variant=[];paths=[]
for variant in ['color','grayscale']:
    path=OUT/f'S20-M1-{variant}.pdf';reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages];whole=compact(texts)
    assert len(texts)==32
    assert all(i in whole for i in ids),[i for i in ids if i not in whole]
    assert not any(t in whole for t in ['6000','P13-SRC','прокрутите','прокручивать'])
    for t in ['S20','30 цельных','DRAFT','UNVERIFIED_PROFILE','геометрических','изготовления','1190','1100','350','50','F1:11','F2:8','F3:11']:assert compact(t) in compact(texts[0]),t
    selected=next(i for i,t in enumerate(texts) if 'выбран на экране' in t);assert selected==2
    for t in ['F2-04','3500,178567','4242,640687','3722,917203','700','1190','Модуль350','фаза50','неизвестно']:assert compact(t) in compact(texts[selected]),t
    minimum=100;bounds=[];curves=[]
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
            chars=[c for c in page.chars if c['text'].strip()];sizes=[c['size'] if c['upright'] else c['width'] for c in chars];minimum=min(minimum,min(sizes));assert min(sizes)>=7.99,(variant,i+1,min(sizes))
            for word in page.extract_words():assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(variant,i+1,word)
            bounds.append({'page':i+1,'minimumFontPt':min(sizes),'chars':len(chars)});curves.append([c.get('pts') for c in page.curves])
    texts_by_variant.append(texts);paths.append(curves)
    render=OUT/'pdf-render'/variant;render.mkdir(parents=True,exist_ok=True)
    subprocess.run(['pdftoppm','-r','40','-png',str(path),str(render/'page')],check=True,capture_output=True)
    pages=sorted(render.glob('page-*.png'));assert len(pages)==len(texts);chroma=0
    for file in pages:
        if variant=='grayscale':
            with Image.open(file) as im:
                r,g,b=im.convert('RGB').split();spread=max(ImageChops.difference(r,g).getextrema()[1],ImageChops.difference(g,b).getextrema()[1]);chroma=max(chroma,spread);assert spread<=2,(file,spread)
    for start in range(0,len(pages),12):
        batch=pages[start:start+12];canvas=Image.new('RGB',(1500,345*((len(batch)+2)//3)),'#e1e7eb');draw=ImageDraw.Draw(canvas)
        for j,file in enumerate(batch):
            with Image.open(file) as im:thumb=ImageOps.contain(im.convert('RGB'),(480,310));canvas.paste(thumb,((j%3)*500+(500-thumb.width)//2,(j//3)*345+5))
            draw.text(((j%3)*500+10,(j//3)*345+320),f'{variant} / {start+j+1}',fill='black')
        canvas.save(render/f'contact-{start//12+1}.jpg',quality=87)
    for num,name in [(1,'intro'),(2,'overview'),(selected+1,'F2-04')]:subprocess.run(['pdftoppm','-f',str(num),'-l',str(num),'-r','100','-singlefile','-png',str(path),str(render/name)],check=True,capture_output=True)
    reports.append({'variant':variant,'pages':len(texts),'allPhysicalIds':len(ids),'minimumFontPt':minimum,'grayMaxChroma':chroma if variant=='grayscale' else None,'bounds':bounds,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
assert texts_by_variant[0]==texts_by_variant[1];assert paths[0]==paths[1]
svg=[]
for file in (OUT/'browser').glob('*.svg'):
    tree=ET.parse(file);allids=[e.attrib['id'] for e in tree.iter() if 'id' in e.attrib];assert len(allids)==len(set(allids));svg.append(file.name)
assert len(svg)==35
result={'status':'PASS','pdf':reports,'sameText':True,'sameVectorGeometry':True,'firstPageSelfContained':True,'allTextWithinPaper':True,'strictXMLStandaloneSVG':svg}
(OUT/'pdf-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8');print(json.dumps({**result,'pdf':[{k:v for k,v in r.items() if k!='bounds'} for r in reports]},ensure_ascii=False))
