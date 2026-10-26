#!/usr/bin/env python3
"""Main-authored engineering UI reference art. NOT application runtime or manufacture proof.
Source of geometry: POC05 S11 vertices and local coordinate contract (§4, §17).
Recomputed independently from shapely polygon intersection.
"""
import math,json,copy,os,hashlib,re
from pathlib import Path
import svgwrite
import cairosvg
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
BASE=Path(__file__).resolve().parent.parent
S=BASE/'svg';P=BASE/'png';D=BASE/'data'
for d in [S,P,D]:d.mkdir(exist_ok=True)
BG='#F3F6F7'; NAVY='#143349'; GRAY='#516b79'; MUTED='#768b96'; BLUE='#177DA1'; STROKE='#9CB4BF'; WHITE='#FFFFFF'; SOFT='#E4EBEE'; TEAL='#2A806F'; ORANGE='#B9653F'; ERROR='#9E3338'
FC={'F1':('#D9EDF5','#18769B'),'F2':('#FFEAD8','#B66832'),'F3':('#EAE7F8','#6B60AE'),'F4':('#DDF1E9','#328471')}
L=12000;W=8000;G=1150;EFF=1100;SRC=6000;STEP=10
GLOBAL={'E0':(0,0),'E1':(12000,0),'E2':(12000,8000),'E3':(0,8000),'R0':(3000,4000),'R1':(9000,4000)}
FACE_V={'F1':['E0','E1','R1','R0'],'F2':['E1','E2','R1'],'F3':['E2','E3','R0','R1'],'F4':['E3','E0','R0']}
CHART={'F1':{'B':12000,'H':4000,'scale':1.25,'X':3000,'T':6000,'eave':'E0→E1','top':'Конёк R0–R1','name':'Передний скат · трапеция'},
 'F2':{'B':8000,'H':3000,'scale':math.sqrt(2),'X':4000,'T':0,'eave':'E1→E2','top':'Вершина R1 · рёбра вальмы','name':'Правый скат · треугольник'},
 'F3':{'B':12000,'H':4000,'scale':1.25,'X':3000,'T':6000,'eave':'E2→E3','top':'Конёк R1–R0','name':'Задний скат · трапеция'},
 'F4':{'B':8000,'H':3000,'scale':math.sqrt(2),'X':4000,'T':0,'eave':'E3→E0','top':'Вершина R0 · рёбра вальмы','name':'Левый скат · треугольник'}}

def trpoly(face):
 d=CHART[face]; b=d['B']; y=d['H']*d['scale'];x=d['X'];t=d['T'];return Polygon([(0,0),(b,0),(x+t,y),(x,y)]) if t else Polygon([(0,0),(b,0),(x,y)])

def proj(face,u,v):
 # (u,v_true) -> global XY plan, inverse of signed chart basis
 p=v/CHART[face]['scale'];return {'F1':(u,p),'F2':(12000-p,u),'F3':(12000-u,8000-p),'F4':(p,8000-u)}[face]

def poly_points(p):return list(p.exterior.coords)[:-1]

def render_path(points):return ' '.join(('M' if i==0 else 'L')+f'{x:.4f},{y:.4f}' for i,(x,y) in enumerate(points))+' Z'

FACES={};ALL=[]
for fid in ['F1','F2','F3','F4']:
 roof=trpoly(fid);d=CHART[fid];n=1+math.ceil((d['B']-G)/EFF);sheets=[];seen=[]
 for i in range(n):
  start=i*EFF;globalk=roof.intersection(box(start,0,start+G,SRC)); assert isinstance(globalk,Polygon) and globalk.area>0
  # convert face local to source local by x-start
  k=Polygon([(x-start,y) for x,y in poly_points(globalk)])
  blank=box(0,0,G,SRC); w=blank.difference(k)
  inter=globalk.intersection(unary_union(seen)).area if seen else 0
  need=globalk.bounds[3];chosen=math.ceil((need-1e-9)/STEP)*STEP
  assert chosen<=6000
  sheet={'id':f'{fid}-{i+1:02d}','faceId':fid,'index':i+1,'uStart':start,'uEnd':start+G,
     'selectedLengthMm':chosen,'needLengthMm':need,'keepAreaMm2':k.area,'lapAreaMm2':inter,
     'wasteAreaMm2':w.area,'keepPolygonLocal':poly_points(k),'keepPolygonFace':poly_points(globalk),
     'wasteComponentsLocal':([poly_points(w)] if isinstance(w,Polygon) else [poly_points(c) for c in w.geoms if isinstance(c,Polygon)]),
     'sourceBlank':{'lengthMm':6000,'grossWidthMm':G}}
  assert abs(k.area+w.area-G*SRC)<1e-5
  seen.append(globalk);sheets.append(sheet);ALL.append(sheet)
 assert roof.symmetric_difference(unary_union(seen)).area<1e-5
 FACES[fid]={'faceId':fid,'roofAreaMm2':roof.area,'retainedAreaMm2':sum(x['keepAreaMm2'] for x in sheets),
  'lapAreaMm2':sum(x['lapAreaMm2'] for x in sheets),'wasteAreaMm2':sum(x['wasteAreaMm2'] for x in sheets),
  'sheetCount':len(sheets),'sheets':sheets,'chart':d,'faceVertexIds':FACE_V[fid]}
assert len(ALL)==38
GROSS=sum(G*SRC for s in ALL);RETAIN=sum(s['keepAreaMm2'] for s in ALL);WASTE=sum(s['wasteAreaMm2'] for s in ALL)
COVER=sum(v['roofAreaMm2'] for v in FACES.values());LAP=sum(s['lapAreaMm2'] for s in ALL)
assert math.isclose(GROSS,RETAIN+WASTE,abs_tol=1e-4)
assert math.isclose(RETAIN,COVER+LAP,abs_tol=1e-4)
DATA={'status':'DESIGN_REFERENCE_TEST_ONLY','source':'MAIN independent geometry S11 POC05 25.10.2026','input':{'template':'S11','L':12000,'W':8000,'a':3000,'h':3000,'grossWidth':G,'workingWidth':EFF,'stockLength':SRC,'lengthStep':STEP},
 'verticesXYZ':{k:[x,y,(3000 if k.startswith('R') else 0)] for k,(x,y) in GLOBAL.items()},'faces':FACES,
 'total':{'count':38,'sourceRunningMm':38*SRC,'grossAreaMm2':GROSS,'roofCoverMm2':COVER,'retainedAreaMm2':RETAIN,'lapAreaMm2':LAP,'removedAreaMm2':WASTE},
 'limitations':['Демонстрационная номинальная модель. Фактический производственный профиль/переходы HIP неизвестны.','Offcut reuse OFF.','Нет заводской/монтажной допустимости.','Не считать результат оптимальным.']}
(D/'S11_independent_geometry.json').write_text(json.dumps(DATA,ensure_ascii=False,indent=2),encoding='utf-8')
SEL=next(x for x in ALL if x['id']=='F2-04')

def make(name,title,sub,w=1600,h=960):
 dwg=svgwrite.Drawing(str(S/f'{name}.svg'),size=(f'{w}px',f'{h}px'),viewBox=f'0 0 {w} {h}')
 dwg.add(dwg.rect(insert=(0,0),size=(w,h),fill=BG))
 # top line and page content
 dwg.add(dwg.rect(insert=(0,0),size=(w,13),fill=NAVY))
 if w<600:
  text(dwg,'КРОВЕЛЬНЫЙ ИНЖЕНЕР / MAIN',33,57,12,GRAY,700)
  text(dwg,title,33,108,32,NAVY,700)
  text(dwg,sub,33,144,16,GRAY,400)
  dwg.add(dwg.line((33,h-58),(w-33,h-58),stroke='#CCD9DF',stroke_width=1))
  text(dwg,'DRAFT · НЕ ДЛЯ ЗАКАЗА · ТОЛЬКО 2D',33,h-30,12,GRAY,600)
 else:
  text(dwg,'КРОВЕЛЬНЫЙ ИНЖЕНЕР   /   MAIN DESIGN REFERENCE',58,57,13,GRAY,700,letter_spacing='1.2px')
  text(dwg,title,58,111,36,NAVY,700)
  text(dwg,sub,60,146,17,GRAY,400)
  dwg.add(dwg.line((58,h-58),(w-58,h-58),stroke='#CCD9DF',stroke_width=1))
  text(dwg,'ПРЕДВАРИТЕЛЬНО · НЕ ДЛЯ ЗАКАЗА     •     2D без 3D     •     размеры, мм',58,h-30,13,GRAY,600)
  text(dwg,name.upper().replace('_',' / '),w-60,h-30,12,MUTED,600,anchor='end')
 return dwg

def text(dwg,s,x,y,size=17,color=NAVY,weight=400,anchor=None,**other):
 # wrap is manual for crafted layouts
 a={'insert':(x,y),'font_size':size,'fill':color,'font_family':'Inter, Noto Sans, DejaVu Sans, sans-serif','font_weight':weight}
 if anchor:a['text_anchor']=anchor
 a.update(other)
 dwg.add(dwg.text(str(s),**a))

def line(d,a,b,color=STROKE,sw=1.5,dash=None):
 kw={'start':a,'end':b,'stroke':color,'stroke_width':sw}
 if dash:kw['stroke_dasharray']=dash
 d.add(d.line(**kw))

def rect(d,x,y,w,h,r=14,fill=WHITE,stroke=None):
 d.add(d.rect(insert=(x,y),size=(w,h),rx=r,ry=r,fill=fill,stroke=stroke or 'none'))

def poly(d,points,fill='none',stroke=NAVY,sw=2.3,extra=None):
 kw={'points':points,'fill':fill,'stroke':stroke,'stroke_width':sw,'stroke_linejoin':'round'}
 if extra:kw.update(extra)
 d.add(d.polygon(**kw))

def chip(d,label,x,y,fg=NAVY,bg='#E7EFF2',width=None):
 ww=width or max(98,18+len(label)*8.5)
 rect(d,x,y-19,ww,30,8,bg);text(d,label,x+12,y+2,13,fg,700)
 return ww

def dim(d,p,q,label,dy=0,dx=0,color=GRAY,fs=14):
 a=(p[0]+dx,p[1]+dy);b=(q[0]+dx,q[1]+dy);line(d,a,b,color,1.4);vv=(b[0]-a[0],b[1]-a[1]);norm=math.hypot(*vv)
 if norm:
  ux,uy=vv[0]/norm,vv[1]/norm;nx,ny=-uy,ux
  for xx,yy in (a,b):line(d,(xx-4*nx,yy-4*ny),(xx+4*nx,yy+4*ny),color,1.3)
 text(d,label,(a[0]+b[0])/2,(a[1]+b[1])/2-8,fs,color,700,anchor='middle')

def legend(d,arr,x,y,space=188):
 for i,(color,label) in enumerate(arr):
  rect(d,x+i*space,y-13,19,19,4,color);text(d,label,x+27+i*space,y+3,15,GRAY,500)

def xyplan(x,y,ox=170,oy=695,scale=.048):return (ox+x*scale,oy-y*scale)

def face_global_poly(face):return [GLOBAL[k] for k in FACE_V[face]]

def mini_plan(d,x0,y0,sc,show_strips=False,selected=True,show_vertices=False):
 pos=lambda xy:(x0+xy[0]*sc,y0-xy[1]*sc)
 for f in ['F1','F2','F3','F4']:
  fill,border=FC[f];pts=[pos(xy) for xy in face_global_poly(f)]
  poly(d,pts,fill,border,2)
 if show_strips:
  f='F2';pglob=Polygon(face_global_poly(f))
  for si in FACES[f]['sheets']:
   b=si['uStart'];boundary=Polygon([(0,b),(12000,b),(12000,b+G),(0,b+G)])
   sl=pglob.intersection(boundary)
   if not sl.is_empty and sl.geom_type=='Polygon':poly(d,[pos(xy) for xy in poly_points(sl)],'none','#C27B4A',0.75)
 if selected:
  f='F2';pglob=Polygon(face_global_poly(f));band=Polygon([(0,3300),(12000,3300),(12000,4450),(0,4450)]);sel=pglob.intersection(band)
  poly(d,[pos(xy) for xy in poly_points(sel)],'#EAB168','#8E4B20',4)
 for a,b in [('R0','R1')]:line(d,pos(GLOBAL[a]),pos(GLOBAL[b]),NAVY,6)
 if show_vertices:
  for k,xy in GLOBAL.items():
   px,py=pos(xy);d.add(d.circle(center=(px,py),r=4,fill=NAVY));text(d,k,px+(10 if k not in ['E1','E2'] else -10),py+(-11 if k in ['E2','E3','R0','R1'] else 21),14,NAVY,700,anchor='end' if k in ['E1','E2'] else None)
 return pos

# --- 01 master plan ---
d=make('01_S11_plan','Скаты на одной крыше','S11 · вальмовая крыша · вид сверху (план), ориентация условная')
rect(d,60,174,1000,646);rect(d,1082,174,458,646)
pp=mini_plan(d,170,680,.054,True,True,True)
for k,(name,pt) in {'F1':('F1 · трапеция',(6000,1900)),'F2':('F2',(11000,4300)),
 'F3':('F3 · трапеция',(6000,6200)),'F4':('F4',(1400,4300))}.items():
 x,y=pp(pt);text(d,name,x,y,19,FC[k][1],700,anchor='middle')
line(d,pp((0,0)),pp((12000,0)),TEAL,5);line(d,pp((0,8000)),pp((12000,8000)),TEAL,5)
text(d,'Карниз E0–E1',pp((6000,0))[0],pp((6000,0))[1]+44,17,TEAL,700,anchor='middle')
text(d,'Карниз E2–E3',pp((6000,8000))[0],pp((6000,8000))[1]-22,17,TEAL,700,anchor='middle')
text(d,'Конёк R0–R1',pp((6000,4000))[0],pp((6000,4000))[1]-17,18,NAVY,700,anchor='middle')
text(d,'12 000 мм · длина карниза',510,794,16,GRAY,700,anchor='middle')
text(d,'8 000 мм · плановая ширина',115,469,16,GRAY,700,anchor='middle',transform='rotate(-90 115 469)')
chip(d,'ВЫБРАН F2-04',1100,230,ORANGE,'#FFF0E4',200)
for i,(a,b) in enumerate([('F1','Передний · 11 листов'),('F2','Правый · 8 листов'),('F3','Задний · 11 листов'),('F4','Левый · 8 листов')]):
 y=306+73*i;color=FC[a][1];rect(d,1110,y-22,12,36,3,color);text(d,a,1138,y+2,18,color,700);text(d,b,1204,y+2,18,NAVY,600)
line(d,(1100,597),(1520,597),'#CDDDE3',1)
text(d,'Общие рёбра',1110,640,19,NAVY,700)
text(d,'Конёк R0–R1; наклонные линии — вальмы.',1110,670,14,GRAY)
text(d,'Зелёный внешний край — карниз.',1110,695,14,GRAY)
text(d,'Угол ската нельзя считывать с плана.',1110,720,14,ORANGE,700)
text(d,'Выделение F2-04: действительная полоса на F2.',1110,757,13,GRAY)
d.save()
# 02 unfolded four faces
d=make('02_S11_unfolded','Развёртки: каждый скат без зеркальных ошибок','Карниз снизу · истинная длина вверх по скату · направление поперёк указано от вершины E... к E...')
for k,(x0,y0) in enumerate([(60,184),(814,184),(60,501),(814,501)]):
 f=['F1','F2','F3','F4'][k];c=CHART[f];r=trpoly(f);fill,color=FC[f]
 rect(d,x0,y0,720,299)
 chip(d,f,x0+20,y0+42,color,fill,68)
 text(d,c['name'],x0+103,y0+43,18,NAVY,700)
 sx=570/c['B'];sy=176/(c['H']*c['scale']);sc=min(sx,sy)
 cx=x0+((720-c['B']*sc)/2);bot=y0+246
 xy=lambda pt:(cx+pt[0]*sc,bot-pt[1]*sc)
 poly(d,[xy(pt) for pt in poly_points(r)],fill,color,2.6)
 if f=='F2':
  for sh in FACES[f]['sheets']:
   if sh['id']=='F2-04':poly(d,[xy(pt) for pt in sh['keepPolygonFace']],'#EAB168','#9C5627',2.3)
 text(d,'Карниз: '+c['eave'],x0+23,y0+273,14,TEAL,700)
 text(d,'Длина вверх: '+('5 000 мм' if f in ['F1','F3'] else '≈4 242,641 мм'),x0+445,y0+273,14,GRAY,700)
 text(d,'Верх: '+c['top'],x0+445,y0+64,12,GRAY,600)
d.save()

# 03 selected F2-04 physical sheet
p=SEL;local=Polygon(p['keepPolygonLocal']);
d=make('03_F2-04_source_cut','F2-04 · физический лист и точки разметки','S11 · правый треугольный скат · лист берётся с карниза E1→E2 · без переворота')
rect(d,60,174,840,646);rect(d,922,174,618,646)
x0=391;bot=748;sx=.235;sy=.086
xy=lambda pt:(x0+pt[0]*sx,bot-pt[1]*sy)
rect(d,x0,bot-6000*sy,G*sx,6000*sy,0,'#EDF1F2','#9AAEBA')
for q in p['wasteComponentsLocal']:
 poly(d,[xy(pt) for pt in q],'#D8E0E3','#A5B5BC',1.0,{'fill_opacity':.82})
poly(d,[xy(pt) for pt in p['keepPolygonLocal']],'#A8D9E0',BLUE,3)
# Conditional first transverse cut at selected length 4250 (not a proved machine sequence).
line(d,xy((0,4250)),xy((1150,4250)),ORANGE,1.6,'5,4')
text(d,'Условная выбранная длина 4 250 мм',x0-270,bot-4250*sy-27,13,ORANGE,700)
text(d,'Удалить · номинально',x0+G*sx/2,bot-5300*sy,14,GRAY,600,anchor='middle')
text(d,'Оставить на крыше',x0+G*sx/2,bot-1000*sy,14,NAVY,700,anchor='middle')
line(d,xy((0,0)),xy((1150,0)),TEAL,4)
text(d,'КАРНИЗНЫЙ ТОРЕЦ',x0+G*sx/2,bot+22,14,TEAL,700,anchor='middle')
dim(d,xy((0,6000)),xy((1150,6000)),'1 150 мм',dy=-25)
dim(d,xy((0,0)),xy((0,6000)),'6 000 мм',dx=-43,fs=14)
# Mark vertices of contour A/B/C by known u
V=[(0,3500.1785668734105,'A'),(700,4242.640687119286,'B'),(1150,3765.343609818366,'C')]
for vx,vy,tag in V:
 X,Y=xy((vx,vy));d.add(d.circle(center=(X,Y),r=5,fill=ORANGE,stroke=WHITE,stroke_width=1.5));text(d,tag,X+(11 if tag!='C' else -12),Y-9,17,ORANGE,800)
dim(d,xy((0,0)),xy((700,0)),'700 мм',dy=61,color=ORANGE)
line(d,xy((700,0)),xy((700,4242.640687119286)),ORANGE,1.1,'4,5')
text(d,'≈4 242,641 мм',x0+G*sx+55,bot-4242.640687119286*sy,14,ORANGE,700)
text(d,'A: ≈3 500,179 мм',x0-180,bot-3500.1785668734105*sy-15,14,NAVY,700)
text(d,'C: ≈3 765,344 мм',x0+G*sx+45,bot-3765.343609818366*sy+42,14,NAVY,700)
chip(d,'НЕ ПЕРЕВОРАЧИВАТЬ',940,230,ORANGE,'#FFF0E4',277)
text(d,'Три точки верхнего контура',946,291,23,NAVY,700)
for j,(key,val) in enumerate([('A','От левого края 0; от карниза ≈3 500,179'),('B','От левого края 700; от карниза ≈4 242,641'),('C','От левого края 1 150; от карниза ≈3 765,344')]):
 yy=335+j*62;text(d,key,946,yy,22,ORANGE,800);text(d,val,980,yy,16,NAVY,500)
line(d,(945,515),(1510,515),'#D9E1E5',1)
text(d,'Исходник: 6 000 × 1 150 мм',946,559,18,NAVY,700)
text(d,'Первая выбранная длина: 4 250 мм',946,581,14,GRAY,600)
text(d,'Оставленный металл: ≈4,512 м²',946,618,18,BLUE,700)
text(d,'Боковой нахлёст: ≈0,176 м²',946,647,16,GRAY,600)
text(d,'Удаляется: ≈2,388 м²',946,682,17,GRAY,600)
text(d,'6,900 ≈ 4,512 + 2,388 м²',946,718,15,GRAY,500)
text(d,'Рез/крепление/замок: производственно НЕ подтверждены.',946,763,14,ORANGE,600)
d.save()

# 04 Stage17 trapezoid corrected anatomy
D17=make('04_T17_trapezoid_orientation','Одна трапеция: что за фигура и где лист F1-06','T17-01 · отдельный скат, НЕ вся крыша · 6 000 низ / 4 500 верх / сдвиг 500 / истинный скат 4 000')
rect(D17,60,174,780,646);rect(D17,864,174,676,646)
tr=Polygon([(0,0),(6000,0),(5000,4000),(500,4000)])
ox=170;oy=707;sc=.090
uv=lambda p:(ox+p[0]*sc,oy-p[1]*sc)
poly(D17,[uv(p) for p in poly_points(tr)],'#E2EFF4',BLUE,3)
for i in range(6):
 x=i*1100;part=tr.intersection(box(x,0,x+1150,4000))
 if part.area>0:
  poly(D17,[uv(p) for p in poly_points(part)],'none',STROKE,1.2)
  if i==5:poly(D17,[uv(p) for p in poly_points(part)],'#F7C18A',ORANGE,3)
line(D17,uv((0,0)),uv((6000,0)),TEAL,5)
text(D17,'КАРНИЗ / НИЗ',uv((3000,0))[0],uv((3000,0))[1]+35,18,TEAL,800,anchor='middle')
text(D17,'ВЕРХ СКАТА · условная верхняя граница',uv((2700,4000))[0],uv((2700,4000))[1]-23,16,GRAY,700,anchor='middle')
text(D17,'6 000 мм',uv((3000,0))[0],uv((3000,0))[1]+80,17,NAVY,700,anchor='middle')
text(D17,'4 500 мм',uv((2700,4000))[0],uv((2700,4000))[1]-49,17,NAVY,700,anchor='middle')
text(D17,'500 мм · верх сдвинут вправо',190,220,17,ORANGE,700)
text(D17,'4 000 мм · длина по скату',123,520,15,GRAY,700,anchor='middle',transform='rotate(-90 123 520)')
chip(D17,'F1-06 · крайний лист',881,230,ORANGE,'#FFF0E4',260)
text(D17,'Исходник 6 000 × 1 150 мм',882,287,20,NAVY,700)
# draw vertical blank x 1080..1253 y350..700 source 6000
x0=1065;bot=697;sx=.17;sy=.061
pv=lambda q:(x0+q[0]*sx,bot-q[1]*sy)
poly(D17,[pv(x) for x in [(0,0),(1150,0),(1150,6000),(0,6000)]],'#E3E9ED',STROKE,1.6)
tri=[(0,0),(500,0),(0,2000)]
poly(D17,[pv(x) for x in tri],'#F7C18A',ORANGE,3)
text(D17,'ОСТАВИТЬ',x0+14,bot-30,14,ORANGE,800)
text(D17,'УДАЛИТЬ',x0+115,bot-220,13,GRAY,700)
dim(D17,pv((0,0)),pv((500,0)),'500 мм',dy=28,color=ORANGE)
dim(D17,pv((0,0)),pv((0,2000)),'2 000 мм',dx=-41,color=ORANGE)
text(D17,'Точки диагонали:',1285,426,17,NAVY,700)
text(D17,'(500; 0) → (0; 2 000)',1285,454,16,GRAY,500)
text(D17,'Это треугольник, не прямоугольник.',913,745,15,ORANGE,700)
text(D17,'Площадь оставленного: 0,5 м²',913,778,16,NAVY,700)
text(D17,'На скате клин справа; в исходнике — слева.',913,807,13,GRAY,600)
D17.save()

# 05 Desktop result
z=make('05_desktop_connected','Результат — вся связанная крыша','UX-макет · 1440+ px · обзор крыши, закупка и выбранный лист в едином контексте')
rect(z,60,180,450,654);rect(z,532,180,1008,654)
chip(z,'ПРЕДВАРИТЕЛЬНО',81,229,ORANGE,'#FFF1E4',211)
text(z,'Нужно купить',82,298,21,NAVY,700)
text(z,'38',82,364,59,NAVY,800);text(z,'исходных листов по 6 м',160,358,20,NAVY,700)
text(z,'228 пог. м',83,407,26,NAVY,700)
text(z,'262,2 м²  ·  металл брутто',83,444,19,GRAY,600)
line(z,(80,474),(490,474),'#D8E3E8',1)
text(z,'F1   передний: 11 листов',83,512,19,FC['F1'][1],600)
text(z,'F2   правый: 8 листов',83,548,19,FC['F2'][1],700)
text(z,'F3   задний: 11 листов',83,584,19,FC['F3'][1],600)
text(z,'F4   левый: 8 листов',83,620,19,FC['F4'][1],600)
rect(z,80,661,408,145,10,'#FFF5EA')
text(z,'Номинальные размеры. Нет допуска на заказ.',98,699,15,ORANGE,700)
text(z,'Все четыре ската включены.',98,728,15,NAVY,600)
text(z,'Монтажные резы не подтверждены.',98,758,15,GRAY,500)
chip(z,'НА КРЫШЕ',556,226,WHITE,BLUE,126);chip(z,'СКАТ',697,226,NAVY,'#E8EFF3',100)
chip(z,'РАСКРОЙ',811,226,NAVY,'#E8EFF3',114);chip(z,'ВЕДОМОСТЬ',939,226,NAVY,'#E8EFF3',142)
mini_plan(z,680,629,.038,True,True,False)
text(z,'Передний F1',786,568,15,FC['F1'][1],700,anchor='middle')
text(z,'Задний F3',920,306,15,FC['F3'][1],700,anchor='middle')
text(z,'F4',705,451,15,FC['F4'][1],700)
text(z,'F2',1085,451,15,FC['F2'][1],700)
rect(z,1139,296,372,361,10,'#F3F7F9','#D7E2E7')
text(z,'Выбран лист F2-04',1160,343,22,NAVY,800)
text(z,'Скат F2 · правый торец',1160,372,15,GRAY)
text(z,'Исходник   6 000 × 1 150',1160,414,16,NAVY,700)
text(z,'Покрываемый контур · 5 вершин',1160,445,15,GRAY)
text(z,'Оставлено ≈4,512 м²',1160,478,16,BLUE,700)
text(z,'Край: карниз E1→E2',1160,515,15,NAVY,600)
text(z,'Отсюда → размеры реза',1160,545,15,GRAY)
rect(z,1159,569,307,49,8,BLUE)
text(z,'ПОКАЗАТЬ РАСКРОЙ',1314,600,16,WHITE,700,anchor='middle')
text(z,'38 листов · 4 ската · выбор связан с PDF',560,780,17,GRAY,600)
z.save()
# 06 mobile
m=make('06_mobile_sheet_navigation','Телефон · 2D','390 CSS px · выбрать скат и лист без 3D',w=470,h=1100)
rect(m,28,184,414,848)
chip(m,'DRAFT · НЕ ДЛЯ ЗАКАЗА',43,227,ORANGE,'#FFF1E4',252)
text(m,'38 исходных листов',44,284,27,NAVY,800)
text(m,'6 000 мм каждый',44,320,18,GRAY,600)
text(m,'228 м',44,366,27,NAVY,800);text(m,'262,2 м² брутто',181,366,18,NAVY,700)
for t,(x,y) in zip(['НА КРЫШЕ','СКАТ','РАСКРОЙ','ВЕДОМОСТЬ'],[(44,393),(246,393),(44,447),(246,447)]):
 rect(m,x,y,180,43,9,BLUE if t=='НА КРЫШЕ' else '#EAF0F3')
 text(m,t,x+90,y+27,14,WHITE if t=='НА КРЫШЕ' else NAVY,700,anchor='middle')
rect(m,43,510,384,235,9,'#F5F8F9','#D5E1E6')
mini_plan(m,74,716,.025,False,True,False)
text(m,'F2',339,630,15,FC['F2'][1],800)
text(m,'F2-04',312,666,15,ORANGE,800)
text(m,'Скат F2 · правый · треугольник',46,787,18,NAVY,700)
text(m,'Карниз E1→E2 · вверх к R1',46,817,15,GRAY,600)
text(m,'Лист F2-04 · 6 000 × 1 150 мм',46,852,17,NAVY,700)
text(m,'Оставить ≈4,512 м² · длина 4 250',46,884,17,BLUE,700)
text(m,'Точки реза: от левого края',46,918,15,GRAY,600)
text(m,'0 / 700 / 1 150 мм',46,948,17,NAVY,700)
text(m,'Размеры и список доступны вне SVG.',46,989,14,GRAY,500)
m.save()
# Device contract: SVG is rendered at 390 CSS px with a 470-unit logical viewBox.
# Text must also be shown outside SVG by implementation; this is reference art only.
mobile_file= S/'06_mobile_sheet_navigation.svg'
mobile=mobile_file.read_text()
mobile=mobile.replace('width="470px"','width="390px"').replace('height="1100px"','height="913px"')
mobile_file.write_text(mobile)

# 07 print A4 landscape schematic layout
pr=make('07_print_sheet','Печатная ведомость · F2-04','Одна страница A4 landscape: понятно, что за скат, какая заготовка, откуда измерять')
rect(pr,60,170,900,647);rect(pr,980,170,560,647)
text(pr,'Объект S11 · вальмовая крыша · 4 ската',84,216,19,NAVY,700)
text(pr,'F2 · правый треугольный / выбран F2-04',84,246,18,ORANGE,700)
text(pr,'Сторона карниза: E1→E2 · направление вверх к вершине R1',84,276,16,GRAY,600)
# diagram smaller bottom-up
xx=398;bb=742;SX=.22;SY=.075
pp=lambda q:(xx+q[0]*SX,bb-q[1]*SY)
poly(pr,[pp(x) for x in [(0,0),(1150,0),(1150,6000),(0,6000)]],'#E3E9ED',STROKE,1.4)
poly(pr,[pp(x) for x in p['keepPolygonLocal']],'#A9D8E0',BLUE,2.8)
dim(pr,pp((0,0)),pp((1150,0)),'1 150 мм',dy=31)
dim(pr,pp((0,0)),pp((0,6000)),'6 000 мм',dx=-44)
for i,(q,y) in enumerate([('A',3500.1785668734105),('B',4242.640687119286),('C',3765.343609818366)]):
 px=[0,700,1150][i];X,Y=pp((px,y));pr.add(pr.circle(center=(X,Y),r=4.5,fill=ORANGE));text(pr,q,X+12,Y-6,16,ORANGE,800)
text(pr,'Оставить: бирюзовый контур. Удалить: серое.',100,799,15,NAVY,600)
text(pr,'Точки исходника · от карнизного торца',1004,226,19,NAVY,700)
for i,(tag,s1,s2) in enumerate([('A','0 мм от левого края','≈3 500,179 мм вверх'),('B','700 мм от левого края','≈4 242,641 мм вверх'),('C','1 150 мм от левого края','≈3 765,344 мм вверх')]):
 y=279+i*119;rect(pr,1001,y-28,518,99,9,'#F4F8F9');chip(pr,tag,1018,y+7,ORANGE,'#FFE8D7',49)
 text(pr,s1,1080,y+4,16,NAVY,700);text(pr,s2,1080,y+34,15,GRAY,600)
line(pr,(999,630),(1509,630),'#CDDCE3',1)
text(pr,'Оставленный металл ≈4,512 м²',1005,667,19,BLUE,700)
text(pr,'Остатки ≈2,388 м² · без повторного использования',1005,699,16,GRAY,600)
text(pr,'Нахлёст ≈0,176 м² (внутри оставленного)',1005,731,15,GRAY,500)
text(pr,'Рез и монтаж для SKU не подтверждены.',1005,774,15,ORANGE,700)
pr.save()
# 08 unsafe mixed error example: S11 h4492, required length ~ 6015 -> chosen 6020
h=4492;require=math.hypot(4000,h);chosen=math.ceil(require/STEP)*STEP
assert chosen==6020,(require,chosen)
f=make('08_no_partial_purchase','Безопасный отказ: нельзя купить неполный комплект','S11 · демонстрационный вариант с увеличенной высотой h=4 492 мм · шаг длины 10 мм')
rect(f,60,178,950,636);rect(f,1036,178,504,636)
chip(f,'ОШИБКА ДЛИНЫ',85,241,ERROR,'#FCE6E7',192)
text(f,'Целый лист из 6 000 мм не подходит',85,300,28,NAVY,800)
text(f,'На трапециевидных скатах F1 и F3:',85,356,20,NAVY,700)
text(f,f'Нужно по геометрии    ≈{require:,.3f} мм'.replace(',',' ').replace('.',','),85,407,22,NAVY,600)
text(f,'По шагу 10 мм           6 020 мм',85,450,22,ERROR,800)
text(f,'В наличии условной модели    6 000 мм',85,492,19,GRAY,600)
rect(f,84,537,884,119,10,'#FCEDEE')
text(f,'НЕ формировать общую закупочную ведомость.',105,583,21,ERROR,800)
text(f,'НЕ показывать оставшиеся частично рассчитанные скаты как весь заказ.',105,620,15,GRAY,600)
text(f,'Выход: уточнить режим/размеры/заводские ограничения.',87,719,18,GRAY,600)
text(f,'Скат F1',1060,259,21,FC['F1'][1],700)
text(f,'UNSUPPORTED',1060,296,15,ERROR,700)
line(f,(1058,318),(1514,318),'#D9E1E5',1)
text(f,'Скат F2',1060,371,21,FC['F2'][1],700)
text(f,'Частичный результат не закупка',1060,404,15,GRAY)
line(f,(1058,428),(1514,428),'#D9E1E5',1)
text(f,'Скат F3',1060,477,21,FC['F3'][1],700)
text(f,'UNSUPPORTED',1060,510,15,ERROR,700)
line(f,(1058,534),(1514,534),'#D9E1E5',1)
text(f,'Скат F4',1060,587,21,FC['F4'][1],700)
text(f,'Частичный результат не закупка',1060,620,15,GRAY)
text(f,'Нет кнопки «Заказать»',1060,731,17,ERROR,700)
f.save()
# 09 types and stage boundaries
r=make('09_roof_types','Разные крыши — разные связи скатов','Плановые схемы из существующих S19 / S20 / S11 / S13 · нельзя добавлять отсутствующий скат')
def smallpoly(draw,xy,fill,stroke):poly(draw,xy,fill,stroke,2)
for j,(name,title,parts,note) in enumerate([
 ('S19','2 ската · двускатная',[[(0,0),(12000,0),(12000,4000),(0,4000)],[(0,4000),(12000,4000),(12000,9000),(0,9000)]],'Есть общий конёк; старый stock принят'),
 ('S20','3 ската · торец справа',[[(0,0),(12000,0),(9000,4000),(0,4000)],[(12000,0),(12000,8000),(9000,4000)],[(12000,8000),(0,8000),(0,4000),(9000,4000)]],'Слева нет четвёртого кровельного ската'),
 ('S11','4 ската · вальма',[face_global_poly(k) for k in ['F1','F2','F3','F4']],'Stage 18A: новый full-stock эталон'),
 ('S13','4 ската · шатёр',[[(0,0),(12000,0),(6000,4000)],[(12000,0),(12000,8000),(6000,4000)],[(12000,8000),(0,8000),(6000,4000)],[(0,8000),(0,0),(6000,4000)]],'Общая вершина, но конька НЕТ')]):
 x=60+(j%2)*754;y=180+(j//2)*324
 rect(r,x,y,721,299)
 chip(r,name,x+22,y+47,NAVY,'#E8EFF3',68);text(r,title,x+104,y+46,21,NAVY,700)
 sc=min(590/12000,167/(9000 if name=='S19' else 8000));ox=x+75;oy=y+245
 clr=list(FC.values());
 for i,pa in enumerate(parts):
  poly(r,[(ox+px*sc,oy-py*sc) for px,py in pa],clr[i%4][0],clr[i%4][1],1.8)
 text(r,note,x+22,y+284,15,GRAY,600)
r.save()

# 10 data chain 2D-first
flow=make('10_data_integrity','Одна геометрия · несколько понятных видов','Любая цифра и точка реза выводится из одного расчётного результата, не из отдельного макета')
for x,y,w,h,heading,details in [
 (65,228,449,161,'01 · Подтверждённый ввод','XYZ, граф рёбер, материал, ширины'),
 (576,228,449,161,'02 · Геометрия/покрытие','Скаты, развёртки, контуры, ориентация'),
 (1087,228,449,161,'03 · Физические листы','Исходники 6000, резы, отходы, ID'),
 (65,504,449,188,'04 · SVG «На крыше»','F1–F4 + выбранный F2-04'),
 (576,504,449,188,'05 · SVG «Раскрой»','Линии A/B/C, размеры от карниза'),
 (1087,504,449,188,'06 · Ведомость / PDF','Все 38 ID и общий баланс')]:
 rect(flow,x,y,w,h,14,WHITE);text(flow,heading,x+20,y+54,22,NAVY,700);text(flow,details,x+20,y+92,16,GRAY,500)
for x in [516,1027]:
 line(flow,(x,303),(x+50,303),BLUE,3)
for x in [290,802,1313]:line(flow,(x,391),(x,487),STROKE,1.5,'4,4')
line(flow,(290,446),(1313,446),STROKE,1.5,'4,4')
text(flow,'ONE FROZEN SNAPSHOT · invalidation of old drawings/print after any material change',800,744,19,ORANGE,800,anchor='middle')
text(flow,'3D/Img2Threejs: только добавочный просмотр после физического scope, НЕ источник данных.',800,787,16,GRAY,600,anchor='middle')
flow.save()
# PNG render, XML parse, and check texts
from xml.etree import ElementTree as ET
for fi in sorted(S.glob('*.svg')):
 ET.parse(fi)
 # for nonmobile asset supply 1.35x raster; mobile 2x; readable
 dpi_scale=2.0 if fi.name.startswith('06') else 1.5
 cairosvg.svg2png(url=str(fi),write_to=str(P/(fi.stem+'.png')),scale=dpi_scale)
 print(fi.name,round((P/(fi.stem+'.png')).stat().st_size/1024),'KiB')
print('DATA:',len(ALL),'sheets',GROSS/1e6,RETAIN/1e6,COVER/1e6,LAP/1e6,WASTE/1e6)
