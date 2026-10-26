"""Verify all pages/physical IDs/text geometry and render both PDF variants."""
from pathlib import Path
import json,re,subprocess,hashlib
import xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageChops,ImageDraw
OUT=Path(__file__).resolve().parents[1]/'verification/stage18c'
s=json.loads((OUT/'browser/snapshot.json').read_text('utf-8'))
ids=[i for r in s['schedule'] for i in [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['offcuts']],*[o['id'] for o in r['cutOperations']]]]
assert len(ids)==len(set(ids))==256
compact=lambda t:re.sub(r'\s+','',''.join(t))
note='Расчёт по контуру скатов без добавленных свесов и отступов'
reports=[];variants=[];paths=[]
for variant in ['color','grayscale']:
 path=OUT/f'S13-{variant}.pdf';reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages];alltext=compact(texts)
 assert all(i in alltext for i in ids),[i for i in ids if i not in alltext]
 assert len(texts)==79,'No orphan introduction or ledger pages'
 assert all(compact(k) in compact(texts[0]) for k in [note,'S13','36','6000','216','248,4','F1','F2','F3','F4','E0','E1','E2','E3','A','UNVERIFIED_PROFILE','ширина реза'])
 main=[i for i,t in enumerate(texts) if 'Раскрой исходного листа' in t];assert len(main)==36
 selected=next(i for i in main if 'выбран на экране' in texts[i]);assert 'F2-04' in texts[selected]
 assert all(k in compact(texts[selected]) for k in ['4810,535','5830,952','5174,97','700мм','1150мм'])
 for name in ['F1-10','F3-10','F2-08','F4-08']:
  text=texts[next(i for i in main if name in texts[i])];assert 'Крайняя треугольная часть' in text and 'Возможность крепления не подтверждена' in text
 assert not re.search(r'R[01]',alltext);assert 'коньканет' in alltext;assert compact('Без совмещения деталей') in compact(texts[0]);assert compact('не глобальный минимум') in compact(texts[0]);assert 'UNVERIFIED_PROFILE' in alltext
 assert all('DRAFT' in t and 'не проверено для заказа' in t.lower() for t in texts)
 assert all(len(t)>120 for t in texts),'empty/orphan page'
 bounds=[];curves=[];minimum=100
 with pdfplumber.open(path) as pdf:
  for i,page in enumerate(pdf.pages):
   assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
   chars=[c for c in page.chars if c['text'].strip()];sizes=[c['size'] if c['upright'] else c['width'] for c in chars];minimum=min(minimum,min(sizes));assert min(sizes)>=7.99,(i+1,min(sizes))
   for word in page.extract_words():assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(variant,i+1,word)
   curves.append([c.get('pts') for c in page.curves]);bounds.append({'page':i+1,'fontPt':min(sizes),'textChars':len(chars)})
 variants.append(texts);paths.append(curves)
 render=OUT/'pdf-render'/variant;render.mkdir(parents=True,exist_ok=True)
 # Remove only this verifier's previous numbered renders, never user documents.
 for old in render.glob('page-*.png'):
  assert old.resolve().is_relative_to(render.resolve())
  if old.stem[5:].isdigit():old.unlink()
 subprocess.run(['pdftoppm','-r','45','-png',str(path),str(render/'page')],check=True,capture_output=True)
 pages=sorted(render.glob('page-*.png'));assert len(pages)==len(texts)
 chroma=0
 for file in pages:
  if variant=='grayscale':
   with Image.open(file) as im:
    r,g,b=im.convert('RGB').split();spread=max(ImageChops.difference(r,g).getextrema()[1],ImageChops.difference(g,b).getextrema()[1]);chroma=max(chroma,spread);assert spread<=2,(file,spread)
 for start in range(0,len(pages),12):
  canvas=Image.new('RGB',(1500,345*((len(pages[start:start+12])+2)//3)),'#e1e7eb');draw=ImageDraw.Draw(canvas)
  for j,file in enumerate(pages[start:start+12]):
   with Image.open(file) as im:thumb=ImageOps.contain(im.convert('RGB'),(480,310));canvas.paste(thumb,((j%3)*500+(500-thumb.width)//2,(j//3)*345+5))
   draw.text(((j%3)*500+10,(j//3)*345+320),f'{variant} / {start+j+1}',fill='black')
  canvas.save(render/f'contact-{start//12+1}.jpg',quality=87)
 for num,name in [(1,'purchase'),(selected+1,'F2-04'),(next(i for i in main if 'F1-05' in texts[i])+1,'F1-05'),(next(i for i in main if 'F1-10' in texts[i])+1,'F1-10')]:subprocess.run(['pdftoppm','-f',str(num),'-l',str(num),'-r','110','-singlefile','-png',str(path),str(render/name)],check=True,capture_output=True)
 reports.append({'variant':variant,'pages':len(texts),'physicalIDs':len(ids),'mainDiagrams':len(main),'selectedPage':selected+1,'minimumFontPt':minimum,'maxChroma':chroma,'bounds':bounds,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
assert variants[0]==variants[1];assert paths[0]==paths[1]
svgs=[]
for p in (OUT/'browser').glob('*.svg'):ET.parse(p);svgs.append(p.name)
result={'status':'PASS','pdf':reports,'sameText':True,'sameVectorGeometry':True,'allTextWithinPaper':True,'svgXML':svgs}
(OUT/'pdf-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps({**result,'pdf':[{k:v for k,v in r.items() if k!='bounds'} for r in reports]},ensure_ascii=False))
