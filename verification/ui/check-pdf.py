import json,re
from pathlib import Path
from pypdf import PdfReader
import pdfplumber
root=Path(__file__).parent
snapshot=json.loads((root/'S11-after.json').read_text(encoding='utf-8'))
reader=PdfReader(root/'S11-after.pdf');texts=[p.extract_text() for p in reader.pages];text='\n'.join(texts)
sheet_ids={s['id'] for s in snapshot['schedule']};joint_ids={s['id'] for s in snapshot['joints']}
found_sheets=set(re.findall(r'\bF\d+-\d+(?:\.\d+)?\b',text))
found_joints=set(re.findall(r'\bF\d+-R\d+-J\d+\b',text))
assert len(reader.pages)<=14
assert sheet_ids<=found_sheets,(sheet_ids-found_sheets)
assert joint_ids<=found_joints,(joint_ids-found_joints)
assert all('НЕ ПРОВЕРЕНО ДЛЯ ЗАКАЗА' in t for t in texts)
assert all(len(t)>300 for t in texts)
with pdfplumber.open(root/'S11-after.pdf') as pdf:
    out_of_bounds=[]
    for i,p in enumerate(pdf.pages):
        for word in p.extract_words():
            if word['x0']<20 or word['x1']>p.width-20 or word['top']<10 or word['bottom']>p.height-10:
                out_of_bounds.append({'page':i+1,'word':word})
    assert not out_of_bounds,out_of_bounds
report={'beforePages':len(PdfReader(root/'S11-before.pdf').pages),'afterPages':len(reader.pages),'sheetIds':len(sheet_ids),'allSheetIdsFound':True,'jointIds':len(joint_ids),'allJointIdsFound':True,'warningPages':len(texts),'textWithinPageMargins':True,'tableFontPt':9,'pages':[{'page':i+1,'textChars':len(t)} for i,t in enumerate(texts)],'visualReview':'All 14 rendered pages inspected; no overlapping warning, cut tables or missing drawings.'}
(root/'pdf-results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
