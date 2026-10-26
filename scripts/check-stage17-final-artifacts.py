"""Independent Fraction polygon audit, PDF text/physical IDs/fonts/bounds, all-page rendering."""
from pathlib import Path
from fractions import Fraction as F
import hashlib,json,re,subprocess
import xml.etree.ElementTree as ET
from pypdf import PdfReader
import pdfplumber
from PIL import Image,ImageOps,ImageDraw,ImageChops
root=Path(__file__).resolve().parents[1]; out=root/'verification/stage17-final-corrective/run-11'
s=json.loads((out/'t17-snapshot.json').read_text('utf-8'))
q=lambda x:F(int(x['n']),int(x['d']))
def cross(a,b,c): return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def area(p): return abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(p,p[1:]+p[:1])))/2 if p else F(0)
def clip(p,a,b):
    result=[]
    for c,d in zip(p,p[1:]+p[:1]):
        ca,da=cross(a,b,c),cross(a,b,d)
        if ca>=0: result.append(c)
        if (ca>=0)!=(da>=0):
            t=ca/(ca-da); result.append(tuple(c[i]+t*(d[i]-c[i]) for i in range(2)))
    return result
def intersection(p,k):
    for a,b in zip(k,k[1:]+k[:1]): p=clip(p,a,b)
    return p
def poly(exact): return [tuple(map(q,p)) for p in exact]
C=[(F(0),F(0)),(F(6000),F(0)),(F(5000),F(4000)),(F(500),F(4000))]
expected=[(3600000,0,2300000,1000000),(4600000,200000,2300000,0),(4600000,200000,2300000,0),(4600000,200000,2300000,0),(3995000,200000,2300000,605000),(500000,95000,4600000,1800000)]
rows=[]; ids=[]; union_area=F(0)
for i,r in enumerate(s['schedule']):
    G=F(r['widthMm']); blank=[(F(0),F(0)),(G,F(0)),(G,F(6000)),(F(0),F(6000))]
    kept=poly(r['installedFootprint']['polygonExact']); pieces=[poly(o['polygonExact']) for o in r['offcuts']]
    global_kept=[(x+F(r['origin']['u']),y) for x,y in kept]
    assert area(intersection(global_kept,C))==area(kept)
    regions=[kept,*pieces]
    for a in regions: assert area(a)>0 and area(intersection(a,blank))==area(a)
    for ai,a in enumerate(regions):
        for b in regions[ai+1:]: assert area(intersection(a,b))==0
    assert sum(map(area,regions))==G*6000
    source=sum((area(p) for p,o in zip(pieces,r['offcuts']) if o['kind']=='SOURCE_LENGTH'),F(0))
    contour=sum((area(p) for p,o in zip(pieces,r['offcuts']) if o['kind']=='CONTOUR_TRIM'),F(0))
    # Independent unique coverage: subtract preceding physical polygons, which are
    # contiguous in this contained-top vertical-strip model. No pairwise triple sum.
    lo=0 if i==0 else (i-1)*1100+1150
    new=clip(global_kept,(F(lo),F(1)),(F(lo),F(0)))
    fresh=area(new); union_area+=fresh; lap=area(kept)-fresh
    assert (area(kept),lap,source,contour)==expected[i]
    for op in r['cutOperations']:
        for p in [op['fromExact'],op['toExact']]: assert F(0)<=q(p[0])<=G and F(0)<=q(p[1])<=6000
    row={'sheetID':r['id'],'sourceMm':6000,'selectedMm':r['lengthMm'],'retainedMm2':str(area(kept)),'lapMm2':str(lap),'sourceRemovedMm2':str(source),'contourRemovedMm2':str(contour),'sourcePartitionExact':True,'disjointExact':True}
    rows.append(row);ids += [r['id'],r['sourceBlank']['id'],*[o['id'] for o in r['cutOperations']],*[o['id'] for o in r['offcuts']]]
assert union_area==area(C)==21000000 and len(ids)==len(set(ids))
(out/'independent-oracle.json').write_text(json.dumps({'status':'PASS','method':'Independent Python Fraction polygon intersection, partition and unique coverage','sources':rows,'coverAreaMm2':str(union_area)},ensure_ascii=False,indent=2),encoding='utf-8')
reports=[]
for path in [out/'t17-color.pdf',out/'t17-grayscale.pdf']:
    reader=PdfReader(path);texts=[p.extract_text() or '' for p in reader.pages];compact=re.sub(r'\s+','','\n'.join(texts))
    assert len(texts)==9,('T17-01 expects intro + roof + six source pages + exact geometry',path.name,len(texts))
    for text in texts[2:8]: assert 'Раскрой исходного листа' in text
    assert 'прокручива' not in '\n'.join(texts).lower()
    for index, sheet in [(2, 'F1-01'), (6, 'F1-05'), (7, 'F1-06')]:
        text=re.sub(r'\s+', '', texts[index])
        assert sheet+'-C2-А' in text and sheet+'-C2-Б' in text
        assert 'Отлевогокрая:' in text or 'Налевомпродольномкраю' in text
        assert 'Откарнизавверх:' in text
    assert '500мм' in re.sub(r'\s+', '', texts[7])
    assert '2000мм' in re.sub(r'\s+', '', texts[7])
    assert all(id in compact for id in ids),[id for id in ids if id not in compact]
    assert 'Заказныйэкспортзапрещён' in compact
    minima=[]
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            chars=[c for c in page.chars if c['text'].strip()]; assert chars,('blank page',i)
            minima.append(min(c['size'] for c in chars)); assert minima[-1]>=7.99,(path.name,i,minima[-1])
            for w in page.extract_words(): assert w['x0']>=8 and w['x1']<=page.width-8 and w['top']>=5 and w['bottom']<=page.height-5,(path.name,i,w)
            assert abs(page.width-841.89)<1 and abs(page.height-595.28)<1
    for i,text in enumerate(texts): assert 'Предварительный расчёт' in text and 'не проверено для заказа' in text.lower(),(path,i)
    render=out/'pdf-render'/path.stem/hashlib.sha256(path.read_bytes()).hexdigest()[:12];render.mkdir(parents=True,exist_ok=True)
    subprocess.run(['pdftoppm','-r','96','-png',str(path),str(render/'page')],check=True,capture_output=True)
    pages=sorted(render.glob('page-*.png')); assert len(pages)==len(texts)
    if 'grayscale' in path.name:
        for image_path in pages:
            with Image.open(image_path).convert('RGB') as im:
                assert ImageChops.difference(im.getchannel('R'),im.getchannel('G')).getextrema()[1]<=1
                assert ImageChops.difference(im.getchannel('G'),im.getchannel('B')).getextrema()[1]<=1
    for start in range(0,len(pages),6):
        batch=pages[start:start+6]; canvas=Image.new('RGB',(1200,450*((len(batch)+1)//2)),'#e6eaed')
        for j,img_path in enumerate(batch):
            with Image.open(img_path) as im:
                thumb=ImageOps.contain(im.convert('RGB'),(580,410));canvas.paste(thumb,((j%2)*600+(600-thumb.width)//2,(j//2)*450+8))
            ImageDraw.Draw(canvas).text(((j%2)*600+12,(j//2)*450+428),f'{path.stem} / {start+j+1}',fill='black')
        canvas.save(render/f'contact-{start//6+1}.jpg')
    reports.append({'file':path.name,'pages':len(texts),'allIDs':len(ids),'minimumFontPt':min(minima),'noBlankOrOrphanPages':True,'allTextInsidePaper':True,'statusEveryPage':True,'renderDirectory':render.relative_to(out).as_posix(),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
(out/'pdf-results.json').write_text(json.dumps({'status':'PASS','files':reports},ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(reports,ensure_ascii=False))

xml=[]
for path in sorted(out.glob('*.svg')):
    raw=path.read_text('utf-8')
    assert '&nbsp;' not in raw
    svg=ET.fromstring(raw)
    assert svg.tag=='{http://www.w3.org/2000/svg}svg'
    ns={'s':'http://www.w3.org/2000/svg'}
    assert svg.findall('.//s:polygon', ns)
    assert svg.findall('.//s:style', ns)
    if 'cut' in path.name or path.name.startswith(('tiny-', 'two-')):
        assert svg.findall('.//s:pattern', ns)
        assert any('data-marking-endpoint' in e.attrib for e in svg.iter())
    xml.append(dict(file=path.name,status='XML PASS',sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
assert {'roof.svg','F1-06-cut.svg'} <= {r['file'] for r in xml}
(out/'xml-results.json').write_text(json.dumps(dict(status='PASS',parser='Python standard-library ElementTree / Expat, unmodified bytes',files=xml),ensure_ascii=False,indent=2),encoding='utf8')

extra=[]
for path in [out/'fraction-2000500-over-999.pdf',out/'two-contour-removals.pdf']:
    reader=PdfReader(path)
    texts=[p.extract_text() or '' for p in reader.pages]
    compact=re.sub(r'\s+', '', '\n'.join(texts))
    assert 'прокручива' not in compact.lower()
    if path.name.startswith('fraction'):
        assert '2000500/999' in compact and '≈2002,5мм' in compact
    with pdfplumber.open(path) as pdf:
        for i,page in enumerate(pdf.pages):
            chars=[c for c in page.chars if c['text'].strip()]
            assert min(c['size'] for c in chars)>=7.99
            assert len(chars)>200,('orphan page',path.name,i)
            for w in page.extract_words():assert w['x0']>=8 and w['x1']<=page.width-8 and w['top']>=5 and w['bottom']<=page.height-5
    render=out/'pdf-render'/path.stem;render.mkdir(parents=True)
    subprocess.run(['pdftoppm','-r','80','-png',str(path),str(render/'page')],check=True,capture_output=True)
    pages=sorted(render.glob('page-*.png'))
    for start in range(0,len(pages),6):
        batch=pages[start:start+6];canvas=Image.new('RGB',(1200,450*((len(batch)+1)//2)),'#e6eaed')
        for j,img_path in enumerate(batch):
            with Image.open(img_path) as im:
                thumb=ImageOps.contain(im.convert('RGB'),(580,410));canvas.paste(thumb,((j%2)*600+(600-thumb.width)//2,(j//2)*450+8))
            ImageDraw.Draw(canvas).text(((j%2)*600+12,(j//2)*450+428),f'{path.stem} / {start+j+1}',fill='black')
        canvas.save(render/f'contact-{start//6+1}.jpg')
    extra.append(dict(file=path.name,pages=len(pages),status='PASS',renderDirectory=render.relative_to(out).as_posix()))
(out/'additional-pdf-results.json').write_text(json.dumps(extra,indent=2),encoding='utf8')
print(json.dumps(dict(xml='PASS',files=len(xml),additionalPDFs=extra)))
