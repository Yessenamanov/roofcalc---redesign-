#!/usr/bin/env python3
"""Draw SVG/PDF-reference-like 2D diagrams exclusively from checked witness numbers.
This creates explanatory design art, not manufacturing cutting instructions.
"""
import json,html,math
from pathlib import Path
from xml.etree import ElementTree as ET
import cairosvg

ROOT=Path(__file__).resolve().parents[1]; OD=ROOT/'svg';PD=ROOT/'png';OD.mkdir(exist_ok=True);PD.mkdir(exist_ok=True)
base=json.loads((ROOT/'oracle/HAPPY_S13_10000_8000_3000.json').read_text()); plan=json.loads((ROOT/'oracle/PLANNED_20_SOURCES_P13.json').read_text()); sheets={s['sheetId']:s for s in base['sheets']}
C={'ink':'#132638','muted':'#586777','bg':'#f7f9fb','edge':'#cbd5df','keep':'#176e85','keep2':'#65b6be','roof':'#cde7e8','trim':'#f8e2bd','tail':'#d9e1e8','ok':'#147c61','no':'#a44136','white':'#ffffff'}

def esc(t):return html.escape(str(t),quote=True)
def txt(x,y,s,size=18,fill=None,weight='normal',anchor='start'):
 return f'<text x="{x}" y="{y}" font-size="{size}" font-family="Arial,DejaVu Sans,sans-serif" fill="{fill or C["ink"]}" font-weight="{weight}" text-anchor="{anchor}">{esc(s)}</text>'
def rect(x,y,w,h,fill,rx=0,stroke='none',sw=1):
 return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
def line(x1,y1,x2,y2,color=None,sw=2,dash=None):
 return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color or C["edge"]}" stroke-width="{sw}"'+(f' stroke-dasharray="{dash}"' if dash else '')+'/>'
def poly(points,fill,stroke=None,sw=2):
 return '<polygon points="'+ ' '.join(f'{x:.2f},{y:.2f}' for x,y in points)+f'" fill="{fill}" stroke="{stroke or C["ink"]}" stroke-width="{sw}"/>'
def svg(w,h,body):
 return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="100%" height="100%" fill="{C["bg"]}"/>{body}</svg>'''
def save(name,w,h,body,scale=1.25):
 s=svg(w,h,body); ET.fromstring(s)
 (OD/(name+'.svg')).write_text(s,encoding='utf-8')
 cairosvg.svg2png(bytestring=s.encode('utf-8'),write_to=str(PD/(name+'.png')),output_width=int(w*scale),output_height=int(h*scale))
 print('OK',name)

# 01: side-by-side procurement with precise distinct authority
parts=[txt(55,90,'Одна крыша · 36 целых установленных деталей',36,weight='bold'),txt(56,125,'P13 · шатёр 10×8 м · высота 3 м · профлист 1150/1100 мм',19,C['muted'])]
parts += [rect(55,168,620,410,C['white'],20,C['edge']),rect(725,168,620,410,C['white'],20,C['edge'])]
parts += [txt(85,220,'Действующий режим: каждый лист отдельно',22,weight='bold'),txt(85,294,'36',82,C['ink'],'bold'),txt(238,292,'исходников по 6000 мм',23),txt(85,350,'216 пог. м  /  248,4 м²',28,weight='bold'),txt(85,393,'Все 36 исходников имеют свою физическую ведомость',19,C['muted'])]
parts += [rect(85,445,556,91,'#e9f1f5',14),txt(104,483,'ПРЕДВАРИТЕЛЬНЫЙ РАСЧЁТ',18,C['ink'],'bold'),txt(104,511,'Без доказанного монтажного допуска',17,C['muted'])]
parts += [txt(755,220,'Только математический план совмещения',22,weight='bold'),txt(755,294,'20',82,C['keep'],'bold'),txt(909,292,'исходников по 6000 мм',23),txt(755,350,'120 пог. м  /  138 м²',28,weight='bold'),txt(755,393,'Те же 36 листов: 16 пар + 4 одиночных',19,C['muted'])]
parts += [rect(755,445,556,91,C['trim'],14),txt(774,483,'НЕ ДЛЯ ЗАКАЗА',20,C['no'],'bold'),txt(774,511,'Новые торцы и резка не подтверждены',17,C['ink'])]
parts += [txt(55,630,'Ни количество листов на крыше, ни их расположение не меняются.',22,weight='bold'),txt(55,666,'Имеются две независимые ведомости исходников; их площади и ID нельзя смешивать.',19,C['muted'])]
save('01_compare_two_ledgers',1400,720,''.join(parts))

# 02: full polygon source proof diagram with true geometry from base snapshot
src=plan['sources'][0];g=src['grossWidthMm'];L=src['nominalSourceLengthMm'];x0=115;y0=222;scale=.156
def map_xy(x,y):return (x0+y*scale, y0+(g-x)*scale)
parts=[txt(65,67,'P13-SRC-01 · две детали из одного источника',34,weight='bold'),txt(65,105,'Строгая модель слотов; цветной многоугольник — сохраняемый металл, не полный прямоугольник.',19,C['muted'])]
parts += [rect(x0,y0,L*scale,g*scale,C['trim'],2,C['ink'],2)]
for i,p in enumerate(src['pieces']):
 s=sheets[p['sheetId']]; off=p['sourceStartMm']; vv=[map_xy(xx,yy+off) for xx,yy in s['retainedLocalPolygon']];parts.append(poly(vv,C['keep'] if i==0 else C['keep2'],'#0b596c',1.7))
 if off: parts.append(line(x0+off*scale,y0-17,x0+off*scale,y0+g*scale+25,C['no'],2,'8 5'))
 # labels above
cx=x0+(off+s['selectedLengthMm']/2)*scale
parts += [rect(x0,y0+g*scale+55,5000*scale,54,'#e5f1f3',7),rect(x0+5000*scale,y0+g*scale+55,100*scale,54,'#9ccbd0',3),rect(x0+5100*scale,y0+g*scale+55,900*scale,54,C['tail'],3)]
parts += [txt(x0+390,y0+g*scale+91,'F1-05 · 5000 мм',18,weight='bold',anchor='middle'),txt(x0+5000*scale+100,y0+g*scale+135,'F1-10: 100 мм',17,weight='bold',anchor='middle'),line(x0+5000*scale+8,y0+g*scale+108,x0+5000*scale+8,y0+g*scale+60,C['ink'],1.4),txt(x0+5560*scale,y0+g*scale+91,'900 мм свободно',16,anchor='middle')]
parts += [line(x0,y0-26,x0+L*scale,y0-26,C['ink'],1.8),txt(x0+L*scale/2,y0-39,'6000 мм · длина исходника',20,anchor='middle',weight='bold')]
parts += [txt(x0-16,y0+92,'1150',16,C['muted'],anchor='end'),txt(x0-16,y0+118,'мм',15,C['muted'],anchor='end')]
parts += [line(x0+5000*scale,y0-13,x0+5000*scale,y0+g*scale+2,C['no'],2.5,'7 5'),txt(x0+5000*scale-25,y0-6,'новый торец',16,C['no'],anchor='end')]
parts += [rect(70,568,1240,95,C['white'],14,C['edge']),txt(92,602,'Карниз F1-10 получает новый поперечный срез: пригодность НЕ подтверждена.',20,C['no'],'bold'),txt(92,636,'Изменяется распределение закупленного металла, а не 2D-положение листов на крыше.',19,C['muted'])]
save('02_source01_true_polygons',1400,705,''.join(parts))

# 03: all 20 schematic bins - numeric slots not polygons, label clearly
parts=[txt(56,73,'Карта распределения · 20 исходников',34,weight='bold'),txt(56,108,'Полные слоты выбранной длины; реальные контуры деталей хранятся в полигональном oracle.',18,C['muted'])]
start=148; rowh=52; bx=295; bw=930; total=6000
for idx,src in enumerate(plan['sources']):
 y=start+idx*rowh
 parts.append(txt(60,y+21,f'{idx+1:02d}  {src["faceId"]}',18,weight='bold'))
 parts.append(rect(bx,y,bw,33,C['tail'],4))
 pos=bx
 for pi,p in enumerate(src['pieces']):
  segw=p['selectedLengthMm']/total*bw
  parts.append(rect(pos,y,segw,33,C['keep'] if pi==0 else C['keep2'],2))
  if segw>80:parts.append(txt(pos+segw/2,y+22,p['sheetId'],13,'white' if pi==0 else C['ink'],'bold','middle'))
  pos+=segw
 parts.append(txt(1250,y+23,f'{src["unusedFullWidthEquivalentLengthMm"]} мм',16,C['muted']))
parts += [txt(60,1230,'16 пар + 4 одиночных · сумма выбранных длин 109 560 мм · брутто 138 м²',22,weight='bold'),txt(60,1266,'Ресурсные зазоры — только номинальные, без kerf. Карта не является технологической инструкцией.',18,C['no'])]
save('03_all20_source_slots',1400,1325,''.join(parts),1.1)

# 04: mobile design
parts=[rect(20,20,350,75,C['white'],15,C['edge']),txt(39,54,'Предварительный расчёт',19,weight='bold'),txt(39,78,'S13 · без подтверждения заказа',15,C['muted'])]
parts += [rect(20,112,350,195,C['white'],15,C['edge']),txt(38,144,'Нужно купить · действующий режим',18,weight='bold'),txt(38,211,'36',58,weight='bold'),txt(139,206,'исходников по 6 м',17),txt(38,240,'216 м · 248,4 м²',20,weight='bold'),txt(38,278,'36 деталей на крыше',17,C['muted'])]
parts += [rect(20,322,350,338,'#f6fafc',15,C['edge']),txt(38,353,'Возможный совместный раскрой',18,weight='bold'),txt(38,382,'Только математическое сравнение',15,C['muted']),txt(38,447,'20',58,C['keep'],'bold'),txt(137,442,'источников 6 м',17),txt(38,474,'120 м · 138 м²',20,weight='bold'),txt(38,505,'Те же 36 деталей: 16 пар + 4 одиночных',15,C['muted']),rect(38,529,313,56,C['trim'],10),txt(50,553,'НЕ ДЛЯ ЗАКАЗА',15,C['no'],'bold'),txt(50,575,'Новые кромки и резка неизвестны',13,C['ink']),rect(38,603,312,40,C['white'],9,C['edge']),txt(194,630,'Посмотреть 20 исходников',15,weight='bold',anchor='middle')]
parts += [rect(20,676,350,132,C['white'],15,C['edge']),txt(39,709,'Лист F1-10',18,weight='bold'),txt(39,738,'Отдельная цельная деталь · 100 мм',15),txt(39,764,'Крепление короткого края не проверено.',14,C['no'])]
parts += [txt(20,847,'Не изменять активный план закупки автоматически.',14,C['muted'])]
save('04_mobile_read_only_comparison',390,886,''.join(parts),2)

# 05: failure and decision display
parts=[txt(65,80,'Куда нельзя превращать расчётную экономию',34,weight='bold'),txt(65,117,'Предлагаемый порядок принятия решения: математика → технологические доказательства → только затем заказ.',19,C['muted'])]
rows=[('01','Математика полигона','20 источников / 36 деталей — доказано на P13','MATH PASS',C['ok']),('02','Физический новый торец','Можно ли новый поперечный срез поставить у карниза?','UNKNOWN',C['no']),('03','Профиль, замок и направление','Без отражений; заводское разрешение всё ещё отсутствует','UNKNOWN',C['no']),('04','Ширина пропила / обработка кромки','350 мм — свободная длина пары, не технический допуск','UNKNOWN',C['no']),('05','Закупка и печать','Активный расчёт остаётся: 36 исходников','НЕ МЕНЯТЬ',C['ink'])]
for i,(n,a,b,status,color) in enumerate(rows):
 y=157+i*103;parts += [rect(65,y,1270,88,C['white'],12,C['edge']),txt(88,y+54,n,28,C['muted'],'bold'),txt(152,y+36,a,22,weight='bold'),txt(152,y+66,b,17,C['muted']),txt(1303,y+54,status,17,color,'bold','end')]
parts += [txt(65,713,'STOP: без SKU, правил реза, проверенной новой кромки и крепления нельзя обещать заказ 20 исходников.',19,C['no'],'bold')]
save('05_factory_gates_and_safe_stop',1400,760,''.join(parts))
