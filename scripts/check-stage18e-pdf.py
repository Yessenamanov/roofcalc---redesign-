"""Actual S20 color/gray PDF text, physical IDs, bounds and vector geometry QA."""
from pathlib import Path
import json,re,subprocess,hashlib,xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageChops,ImageDraw
OUT=Path(__file__).resolve().parents[1]/'verification/stage18e'
s=json.loads((OUT/'S20-snapshot.json').read_text('utf-8'))
ids=[i for r in s['schedule'] for i in [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[c['id'] for c in r['cutOperations']]]]
assert len(ids)==len(set(ids))==172
compact=lambda t:re.sub(r'\s+','',''.join(t))
reports=[];texts_by_variant=[];paths=[]
for variant in ['color','grayscale']:
 path=OUT/f'S20-{variant}.pdf';reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages];whole=compact(texts)
 assert all(i in whole for i in ids),[i for i in ids if i not in whole]
 assert not any(t in whole for t in ['F4','P13-SRC','прокрутить'])
 for t in ['S20','30 исходных листов по 6000 мм','180 м','207 м²','трёх скатов','четвёртого ската нет','0 мм','F1','F2','F3','E0','E1','E2','E3','R0','R1','UNVERIFIED_PROFILE','не проверено для заказа']:assert compact(t) in compact(texts[0]),t
 main=[i for i,t in enumerate(texts) if 'Раскрой исходного листа' in t];assert len(main)==30
 selected=next(i for i in main if 'выбран на экране' in texts[i]);assert 'F2-04' in texts[selected]
 for t in ['3500,179','4242,641','3765,344','700 мм','1150 мм','4250 мм']:assert compact(t) in compact(texts[selected]),t
 for sid in ['F1-11','F2-08','F3-11']:assert 'Возможность крепления не подтверждена' in texts[next(i for i in main if sid in texts[i])]
 assert all('DRAFT' in t and 'не проверено для заказа' in t.lower() and len(t)>120 for t in texts)
 curves=[];minimum=100;bounds=[]
 with pdfplumber.open(path) as pdf:
  for i,page in enumerate(pdf.pages):
   assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
   chars=[c for c in page.chars if c['text'].strip()];sizes=[c['size'] if c['upright'] else c['width'] for c in chars];minimum=min(minimum,min(sizes));assert min(sizes)>=7.99,(variant,i+1,min(sizes))
   for word in page.extract_words():assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(variant,i+1,word)
   curves.append([c.get('pts') for c in page.curves]);bounds.append(dict(page=i+1,fontPt=min(sizes),chars=len(chars)))
 paths.append(curves);texts_by_variant.append(texts)
 render=OUT/'pdf-render'/variant;render.mkdir(parents=True,exist_ok=True)
 subprocess.run(['pdftoppm','-r','45','-png',str(path),str(render/'page')],check=True,capture_output=True)
 pages=sorted(render.glob('page-*.png'));assert len(pages)==len(texts);chroma=0
 for file in pages:
  if variant=='grayscale':
   with Image.open(file) as im:
    r,g,b=im.convert('RGB').split();spread=max(ImageChops.difference(r,g).getextrema()[1],ImageChops.difference(g,b).getextrema()[1]);chroma=max(chroma,spread);assert spread<=2
 for start in range(0,len(pages),12):
  batch=pages[start:start+12];canvas=Image.new('RGB',(1500,345*((len(batch)+2)//3)),'#e1e7eb');draw=ImageDraw.Draw(canvas)
  for j,file in enumerate(batch):
   with Image.open(file) as im:thumb=ImageOps.contain(im.convert('RGB'),(480,310));canvas.paste(thumb,((j%3)*500+(500-thumb.width)//2,(j//3)*345+5))
   draw.text(((j%3)*500+10,(j//3)*345+320),f'{variant} / {start+j+1}',fill='black')
  canvas.save(render/f'contact-{start//12+1}.jpg',quality=87)
 for num,name in [(1,'purchase'),(selected+1,'F2-04'),(next(i for i in main if 'F1-11' in texts[i])+1,'F1-11')]:subprocess.run(['pdftoppm','-f',str(num),'-l',str(num),'-r','110','-singlefile','-png',str(path),str(render/name)],check=True,capture_output=True)
 reports.append(dict(variant=variant,pages=len(texts),physicalIds=len(ids),workingSheetDiagrams=len(main),selectedPage=selected+1,minimumFontPt=minimum,grayMaxChroma=chroma if variant=='grayscale' else None,bounds=bounds,sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
assert texts_by_variant[0]==texts_by_variant[1];assert paths[0]==paths[1]
svgs=[]
for file in (OUT/'browser').glob('*.svg'):ET.parse(file);svgs.append(file.name)
assert len(svgs)==66
result=dict(status='PASS',pdf=reports,sameText=True,sameVectorGeometry=True,firstPageSelfContained=True,allTextWithinPaper=True,svgXML=svgs)
(OUT/'pdf-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps({**result,'pdf':[{k:v for k,v in r.items() if k!='bounds'} for r in reports]},ensure_ascii=False))
