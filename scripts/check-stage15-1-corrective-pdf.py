"""Read-only checks of the focused Chrome PDFs, with selected page renders."""
from pathlib import Path
import json,subprocess
from pypdf import PdfReader
import pdfplumber
out=Path(__file__).resolve().parents[1]/'verification/stage15-1-corrective'
report=[]
for name in ['s19','edge-warning']:
    p=out/(name+'.pdf');reader=PdfReader(p);texts=[page.extract_text() or '' for page in reader.pages]
    for text in texts:assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower()
    if name=='s19':
        assert len(texts)==11
        assert 'крайняя полоса почти не добавляет покрытия' not in '\n'.join(texts)
        s=json.loads((out.parent/'stage15-1/s19-grid10-expected.json').read_text('utf-8'))['snapshot']
        for r in s['schedule']:
            for obj in [r,*r['offcuts'],*r['cutOperations']]:assert obj['id'] in '\n'.join(texts)
    else:
        assert '50,000001 мм' in '\n'.join(texts) and '0,000001 мм' in '\n'.join(texts)
        assert 'крепления и монтажа' in '\n'.join(texts)
    with pdfplumber.open(p) as pdf:
        for page in pdf.pages:
            for word in page.extract_words():assert word['x0']>=8 and word['x1']<=page.width-8 and word['top']>=5 and word['bottom']<=page.height-5,(name,word)
    for page in sorted({1,len(texts)}):subprocess.run(['pdftoppm','-f',str(page),'-l',str(page),'-scale-to','1400','-png',str(p),str(out/(name+'-page'))],check=True,capture_output=True)
    report.append({'name':p.name,'pages':len(texts),'warningsEveryPage':True,'wordsWithinPage':True,'firstAndLastRendered':True})
(out/'pdf-results.json').write_text(json.dumps({'status':'PASS','cases':report},indent=2)+'\n',encoding='utf-8');print(json.dumps(report))
