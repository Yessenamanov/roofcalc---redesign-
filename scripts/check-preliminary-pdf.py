"""Read-only QA of browser-generated preliminary PDFs; no calculation changes."""
import sys, json, re, subprocess
from pathlib import Path
from pypdf import PdfReader
import pdfplumber
from PIL import Image, ImageOps, ImageDraw

root=Path(sys.argv[1]); output=root/'pdf-qa'; output.mkdir(exist_ok=True)
report=[]
for path in sorted(root.glob('offline-*.pdf')):
    reader=PdfReader(path); texts=[p.extract_text() or '' for p in reader.pages]
    ids=set(re.findall(r'F\d+-\d+(?:\.\d+)?', '\n'.join(texts)))
    warnings=[i+1 for i,t in enumerate(texts) if 'Предварительный расчёт' not in t or 'не проверено для заказа' not in t]
    assert not warnings,(path.name,warnings)
    bounds=[]
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            for word in page.extract_words():
                if word['x0']<10 or word['x1']>page.width-10 or word['top']<6 or word['bottom']>page.height-6:
                    bounds.append({'page':i+1,'word':word['text']})
    assert not bounds,(path.name,bounds[:10])
    subprocess.run(['pdftoppm','-scale-to','1100','-png',str(path),str(output/path.stem)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    images=sorted(output.glob(path.stem+'-*.png'))
    thumbs=[]
    for i,img in enumerate(images):
        with Image.open(img) as page:
            thumb=ImageOps.contain(page,(550,410)); canvas=Image.new('RGB',(570,440),'#c9cdd0');canvas.paste(thumb,((570-thumb.width)//2,20));ImageDraw.Draw(canvas).text((10,423),f'{path.stem} / page {i+1}',fill='black');thumbs.append(canvas)
    for start in range(0,len(thumbs),8):
        batch=thumbs[start:start+8]; contact=Image.new('RGB',(1140,440*((len(batch)+1)//2)),'white')
        for i,thumb in enumerate(batch):contact.paste(thumb,((i%2)*570,(i//2)*440))
        contact.save(output/(path.stem+f'-contact-{start//8+1}.jpg'))
    report.append({'file':path.name,'pages':len(texts),'warningOnEveryPage':True,'wordsWithinPage':True,'uniqueSheetLikeIds':len(ids),'renderedPages':len(images)})
(root/'pdf-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
