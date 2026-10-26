"""Read-only inspection of every page from the actual Chrome print pipeline."""
from pathlib import Path
import json,re,subprocess
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageDraw
root=Path(__file__).resolve().parents[1]/'verification/stage15-1';out=root/'pdf-qa-final';out.mkdir(exist_ok=True)
report=[]
for path in sorted(root.glob('*.pdf')):
 expected=json.loads(path.with_name(path.stem+'-expected.json').read_text(encoding='utf-8'));s=expected['snapshot'];r=PdfReader(path);texts=[]
 for i,page in enumerate(r.pages):
  text=page.extract_text() or '';texts.append(text)
  assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower(),(path.name,i,'warning')
  assert abs(float(page.mediabox.width)-841.89)<2 and abs(float(page.mediabox.height)-595.28)<2
 all_text='\n'.join(texts)
 for row in s['schedule']:
  assert row['id'] in all_text,(path.name,row['id'])
  for obj in row['offcuts']+row['cutOperations']:assert obj['id'] in all_text,(path.name,obj['id'])
 assert 'Заказный экспорт запрещён' in all_text
 assert not re.search(r'\b(?:UNVERIFIED_PROFILE|DRAFT|RequiredCover|SheetBlank)\b',all_text)
 with pdfplumber.open(path) as pdf:
  for i,page in enumerate(pdf.pages):
   for word in page.extract_words():assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(path.name,i,word)
 subprocess.run(['pdftoppm','-scale-to','1200','-png',str(path),str(out/path.stem)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 pages=sorted(out.glob(path.stem+'-*.png'));thumbs=[]
 for i,p in enumerate(pages):
  with Image.open(p) as image:
   thumb=ImageOps.contain(image,(600,440));canvas=Image.new('RGB',(620,470),'#d9dfe3');canvas.paste(thumb,((620-thumb.width)//2,10));ImageDraw.Draw(canvas).text((12,454),f'{path.stem} / {i+1}',fill='black');thumbs.append(canvas)
 for start in range(0,len(thumbs),8):
  batch=thumbs[start:start+8];contact=Image.new('RGB',(1240,470*((len(batch)+1)//2)),'white')
  for i,t in enumerate(batch):contact.paste(t,((i%2)*620,(i//2)*470))
  contact.save(out/f'{path.stem}-contact-{start//8+1}.jpg')
 report.append({'name':path.name,'pages':len(r.pages),'allIdsAndOperationsPresent':True,'A4Landscape':True,'warningsEveryPage':True,'allWordsWithinPage':True,'allPagesRendered':len(pages)})
(root/'pdf-results.json').write_text(json.dumps({'status':'PASS','cases':report},indent=2),encoding='utf-8');print(json.dumps(report))
