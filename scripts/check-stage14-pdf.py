"""Read-only QA of real Chrome print output: all pages, IDs, paper and bounds."""
from pathlib import Path
import json, re, subprocess
from pypdf import PdfReader
import pdfplumber
from PIL import Image, ImageOps, ImageDraw

root=Path(__file__).resolve().parents[1]/'verification/stage14'
out=root/'pdf-qa';out.mkdir(exist_ok=True)
report=[]
for path in sorted(root.glob('*.pdf')):
    reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages]
    for i,(page,text) in enumerate(zip(reader.pages,texts)):
        assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower(),(path.name,i,'warning')
        assert abs(float(page.mediabox.width)-841.89)<2 and abs(float(page.mediabox.height)-595.28)<2,(path.name,'not A4 landscape')
    expected=json.loads(path.with_name(path.stem+'-expected.json').read_text(encoding='utf-8'))
    all_text='\n'.join(texts)
    assert all(s in all_text for s in expected['ids']),(path.name,'missing sheet ID')
    assert not re.search(r'EDGE-\d|\b(?:UNVERIFIED_PROFILE|DRAFT|RequiredCover|SheetBlank)\b',all_text),(path.name,'internal terms')
    outside=[]
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            for word in page.extract_words():
                if word['x0']<8 or word['x1']>page.width-8 or word['top']<5 or word['bottom']>page.height-5:outside.append({'page':i+1,'word':word['text']})
    assert not outside,(path.name,outside[:10])
    subprocess.run(['pdftoppm','-scale-to','1200','-png',str(path),str(out/path.stem)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    images=sorted(out.glob(path.stem+'-*.png'));thumbs=[]
    for i,image in enumerate(images):
        with Image.open(image) as page:
            thumb=ImageOps.contain(page,(600,440));canvas=Image.new('RGB',(620,470),'#d9dfe3');canvas.paste(thumb,((620-thumb.width)//2,10));ImageDraw.Draw(canvas).text((12,454),f'{path.stem} / page {i+1}',fill='black');thumbs.append(canvas)
    for start in range(0,len(thumbs),8):
        batch=thumbs[start:start+8];contact=Image.new('RGB',(1240,470*((len(batch)+1)//2)),'white')
        for i,thumb in enumerate(batch):contact.paste(thumb,((i%2)*620,(i//2)*470))
        contact.save(out/(path.stem+f'-contact-{start//8+1}.jpg'))
    report.append({'file':path.name,'pages':len(texts),'sheets':len(expected['ids']),'A4':True,'warningsEveryPage':True,'allIdsPresent':True,'wordsWithinPage':True,'allPagesRendered':len(images)})
(root/'pdf-results.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report))
