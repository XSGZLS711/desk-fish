"""原笑容、下颌、额顶保留。自眶上缘到颧部用成对的开合环重新布线。
头骨绑定空间，单位 mm。正面朝 +Z，角色左眼在 +X。
"""
from math import sin,cos,exp,sqrt,pi,atan2
from collections import defaultdict
from functools import lru_cache
from source import Source,Section
def sat(x):return min(1.,max(x,0.))
def ease(x):
 x=sat(x)
 return x*x*(3-2*x)
def interp(a,b,w):return a+(b-a)*w
def mix(a,b,w):return tuple(interp(x,y,w) for x,y in zip(a,b))
def spot(x,y,cx,cy,rx,ry):return exp(-((x-cx)/rx)**2-((y-cy)/ry)**2)
def spline(x,points):
 i=next((i for i in range(1,len(points)-1) if x<=points[i][0]),len(points)-1)
 xa,a=points[i-1];xb,b=points[i]
 xp,p=points[max(i-2,0)];xn,n=points[min(i+1,len(points)-1)]
 t=sat((x-xa)/(xb-xa));d=xb-xa
 return interp(a,b,ease(t))+d*t*(1-t)*((1-t)*(b-p)/(xb-xp)-t*(n-a)/(xn-xa))
WIDTH=[(96,126),(100,129.5),(112,138.5),(125,145.5),(142,151),(166,158),(186,161),(210,158),(223,157)]
DEPTH=[(98,265.4),(108,265.8),(127,260),(148,256.5),(165,258),(183,262.7),(201,267.4),(223,272.6)]
SIDE=[(100,163),(113,163),(126,161),(157,151),(179,159),(203,163),(222,170)]
SNOUT=[(98,9.6),(112,14.9),(125,22.3),(130,23.2),(143,16.1),(158,7.7),(180,3.8),(202,1.6),(223,0)]
LOW,HIGH=100.13,222.31
# 上睑、下睑与角膜的边界共用同一个采样器。眼尾沿太阳穴后转，避免眼线向前悬伸。
def skin(x,y):
 w=spline(y,WIDTH);edge=spline(y,SIDE);u=abs(x)/160
 z=edge+(spline(y,DEPTH)-edge)*sqrt(max(0.,1-u*u))
 X=w*u
 z+=spline(y,SNOUT)*exp(-(X/(21+4*ease((y-135)/20)))**2)
 z+=1.46*spot(u*160,y,85,115,41,25)-3.2*spot(u*160,y,84,160,48,33)
 z+=.59*spot(u*160,y,88,202,59,13)
 z-=5.01*spot(X,y,82,226,61,27)*ease((X-10)/58)
 return (X if x>=0 else -X,y,z)
KEYS=['Basis','Blink','Smile','Wide','Read','Joy']
def bounds(x,key):
 t=sat((abs(x)-36.)/102.)
 h=sqrt(4*t*(1-t)) if 0<t<1 else 0
 # 左右眼角的高度和顶点的位置独立。内侧收圆，外侧留出眨眼时可见的睫尾。
 center=146.2+9.7*t
 bottom=center-28.87*h**.92-2.1*sin(2*pi*t)
 bottom+=5.03*exp(-((t-.183)/.202)**2)*ease(t/.084)-1.14*exp(-((t-.693)/.174)**2)*h
 top=center+43.1*h**.94+5.75*sin(2*pi*t)
 if key in ('Blink','Joy'):
  bottom=center+(-8.7 if key=='Blink' else 13.3)*h*h
  top=bottom
 if key=='Read':
  top-=23.3*h**.91
  bottom+=.18*h
 if key=='Smile':
  bottom+=8.86*h**.94+1.26*sin(2*pi*t)
  top+=1.55*h
 if key=='Wide':
  bottom+=.18*h
  top+=3.8*h
 return bottom,top,h
def fold(x,key,high,h):
 t=sat((abs(x)-36.)/102.)
 # 眶上沟压进同一面颊。眼尾的褶线贴近睫缘，眨眼时内折舒展。
 peak=12.73
 width=4+(peak-4)*h**.8+1.3*h*sin((t-.40)*pi)
 if key in ('Blink','Joy'):width+=8*h
 elif key=='Read':width+=3*h
 a=ease((t-.013)/.153)*ease((.943-t)/.31)
 return min(215,high+width),a
def seam(x,u,key,upper):
 low,high,h=bounds(x,key)
 if upper:
  arc,w=fold(x,key,high,h)
  # 在眶上沟两侧加密环线，形变后依然精确落在同一条流线上。
  y=interp(high,arc,u*2) if u<.5 else interp(arc,219,(u-.5)*2)
 else:y=interp(low,103,u)
 a,b,z=skin(x,y)
 off=abs(y-(high if upper else low))
 z+=h*(1.12 if upper and key not in ('Blink','Joy') else .84)*exp(-((off-2.1)/3.7)**2)
 if upper:
  d=y-arc
  factor=.33 if key in ('Blink','Joy') else .79 if key=='Read' else 1.
  z+=w*factor*(1.15*exp(-((d+4.5)/3.8)**2)-1.17*exp(-(d/2.32)**2)+.46*exp(-((d-5.1)/4.3)**2))*ease(off/5)*ease((219-y)/4.1)
 return a,b,z
def eye(x,u,key):
 p=seam(x,0,key,False)
 q=seam(x,0,key,True)
 b,t,h=bounds(x,key)
 a,y,z=mix(p,q,u)
 # 巩膜轻弧，最凸点低于外眦前缘。开合键与眼睑边界一致。
 z+=2.6*h*sin(u*pi)*(0 if key in ('Blink','Joy') else 1)
 return a,y,z
def tint(x,y,z):
 a=abs(x);c=mix((1.,.812,.754),(.919,.603,.55),.25*ease((a-40)/111)+.22*ease((y-175)/45))
 c=mix(c,(1.,.314,.311),.57*spot(a,y,90,116,42,18)+.29*spot(a,y,0,127,19,13))
 return (*c,1.)
class Cloth:
 def __init__(self,name):self.name=name;self.v=[];self.f=[];self.c=[];self.idx={}
 def add(self,ps,c=None):
  key=tuple(round(x,6) for x in ps[0])
  if key in self.idx:return self.idx[key]
  i=len(self.v);self.idx[key]=i;self.v.append(ps);self.c.append(c or tint(*ps[0]));return i
 def join(self,row,nextrow,reverse=False):
  for a,b,c,d in zip(row,row[1:],nextrow[1:],nextrow):
   f=tuple(dict.fromkeys((a,b,c,d)))
   if len(f)>2:self.f.append(f[::-1] if reverse else f)
 def bridge(self,row,after):
  def lengths(ids):
   p=[self.v[i][0] for i in ids]
   d=[0.]
   for a,b in zip(p,p[1:]):d.append(d[-1]+sqrt(sum((x-y)**2 for x,y in zip(a,b))))
   return [x/d[-1] for x in d]
  A=lengths(row);B=lengths(after);i=j=0
  while i+1<len(A) or j+1<len(B):
   if j+1==len(B) or i+1<len(A) and A[i+1]<B[j+1]:
    self.f.append((row[i],row[i+1],after[j]));i+=1
   else:
    self.f.append((row[i],after[j+1],after[j]));j+=1
 def cut(self,raw,y,above):
  v,f=raw;strip=defaultdict(set)
  def point(p):return self.add([p]*len(KEYS))
  for triangle in f:
   t=[];q=[]
   for i,j in zip(triangle,triangle[1:]+triangle[:1]):
    u,r=v[i],v[j];a=(u[1]>y)==above;b=(r[1]>y)==above
    if a:t.append(point(u))
    if a!=b:
     p=point(mix(u,r,(y-u[1])/(r[1]-u[1])));q.append(p);t.append(p)
   if len(q)==2:
    i,j=q;strip[i].add(j);strip[j].add(i)
   if len(t)>2:self.f.append(tuple(t))
  ends=[i for i,v in strip.items() if len(v)==1]
  first=min(ends or strip,key=lambda i:self.v[i][0][0])
  seq=[first]
  while True:
   nxt=next((k for k in strip[seq[-1]] if k not in seq),None)
   if nxt is None:break
   seq.append(nxt)
  assert len(seq)==len(strip)
  if above:return seq
  mid=max(range(len(seq)),key=lambda i:self.v[seq[i]][0][0])
  if self.v[seq[mid//2]][0][2]<145:seq=[seq[0]]+seq[:0:-1];mid=len(seq)-mid
  return seq[:mid+1],seq[mid:]+[seq[0]]
def body(src):
 surface=Cloth('Cheek')
 raw=src.mesh('09')
 lower,back=surface.cut(raw,LOW,False)
 upper=surface.cut(raw,HIGH,True)
 # 先用四边面铺至额顶、口周，再将新旧边圈逐一缝合。位移保留为形态键。
 inner=[36*i/17 for i in range(17)]
 span=[36+102*(1-cos(i*pi/82))*.5 for i in range(83)]
 tail=[138+22*sin(i*pi/32) for i in range(1,17)]
 right=inner+span+tail
 xs=[-x for x in right[1:][::-1]]+right
 for hi in (False,True):
  last=[]
  for j in range(37 if hi else 26):
   u=j/36 if hi else (j/25)**1.24
   line=[surface.add([seam(x,u,key,hi) for key in KEYS]) for x in xs]
   if last:surface.join(last,line,not hi)
   last=line
  if hi:
   l=min(range(len(xs)//2),key=lambda i:abs(surface.v[line[i]][0][0]-surface.v[upper[0]][0][0]))
   r=min(range(len(xs)//2,len(xs)),key=lambda i:abs(surface.v[line[i]][0][0]-surface.v[upper[-1]][0][0]))
   surface.bridge(line[l:r+1],upper)
  else:surface.bridge(lower,line)
 # 后部位于头发内，后脑上侧的开口沿用原模型。
 last=back
 for j in range(1,11):
  row=[]
  for i in range(69):
   a=i*pi/68
   y=LOW+9*j
   p=(cos(a)*spline(y,WIDTH),y,spline(y,SIDE)-120*sin(a))
   row.append(surface.add([p]*len(KEYS)))
  if j==1:surface.bridge(last,row)
  else:surface.join(last,row)
  last=row
 # 让新旧环沿同一条圆滑切线过渡。嘴角处、额发下只保留原始面貌。
 original=Section(*raw)
 @lru_cache(maxsize=None)
 def smooth(p):
  x,y,z=p
  if z<165 or abs(x)>136:return p
  if 91<y<113:
   def sample(Y):
    w=spline(Y,WIDTH);old=original.depth(x,Y)
    if 175<old and Y<100:return old
    if abs(x)>=w:return z
    Z=skin(160*x/w,Y)[2]
    if old>160:return interp(old,Z,ease((Y-98)/13))
    return Z
   smoothZ=sum(a*sample(y+q) for a,q in ((1,-10),(4,-5),(6,0),(4,5),(1,10)))/16
   z=interp(z,smoothZ,ease((y-91)/7)*ease((113-y)/4)*ease((123-abs(x))/21))
  elif 207<y<225:
   u=original.depth(x,y)
   if u>155:z=interp(z,u,ease((y-207)/15))
  elif 229<y<313 and z>215:
   # 原网格上有发饰压出的横沟，改由自然额弧衔接。原发际轮廓和额顶不动。
   target=277.8-97*(1-sqrt(1-min(.99,x*x/(143*143*1.33))))-.0027*(y-267)**2
   z=interp(z,target,ease((y-229)/28)*ease((313-y)/27)*ease((135-abs(x))/35))
  return (x,y,z)
 surface.v=[[smooth(p) for p in a] for a in surface.v]
 yield surface
 for sign in (-1,1):
  obj=Cloth('Left' if sign==1 else 'Right')
  last=[]
  for j in range(55):
   row=[obj.add([eye(sign*x,j/54,k) for k in KEYS],(1.,.94,.978,1.)) for x in span]
   if last:obj.join(last,row,sign<0)
   last=row
  yield obj
def crests():
 # 沿睑缘铺出弧带。箭形尾端和折光是贴在同一曲面上的窄边，距前额不超过薄薄一层。
 for name,colour in [('Ink',(.022,.012,.035,1)),('Violet',(.141,.064,.127,1)),('Line',(.541,.204,.211,1))]:
  obj=Cloth(name)
  def ribbon(side,lo,hi,fn,n=58,r=6):
   last=[]
   for j in range(r+1):
    row=[]
    for i in range(n+1):
     t=i/n;q=j/r;x=interp(lo,hi,t);m=sin(t*pi)
     states=[]
     for k in KEYS:
      b,a,h=bounds(x,k)
      y,z=fn(x,k,t,q,m,b,a,h)
      X,Y,Z=skin(x*side,y)
      states.append((X,Y,Z+z))
     row.append(obj.add(states,colour))
    if last:obj.join(last,row,side<0)
    last=row
  for side in (-1,1):
   if name=='Ink':
    # 一条连续的睫缘顺着眶口卷向外眼角，不再把下眼角和上眼线拼成两个尖端。
    last=[]
    for j in range(9):
     row=[]
     for i in range(105):
      th=pi*i/82
      t=i/82;q=j/8
      x=87-51*cos(th)
      edge=ease(t/.186)*(1-ease((t-1.06)/.208))
      outer=ease((t-.54)/.41)
      forpos=[]
      for k in KEYS:
       b,a,h=bounds(x,k)
       shut=k in ('Blink','Joy')
       main=(.23+8.3*edge+5.3*outer*edge)*(.64 if shut else 1.-.67*ease((t-.91)/.182))
       w=(main*(q-.38)-1.24*h*edge)
       if shut:
        X=x;Y=a+w*(1-ease((t-.82)/.19))
        if t>1:X=138+5*(t-1);Y=b+.015*q
       else:
        X=x-.69*w*cos(th)
        Y=(a if i<=82 else b)+w*sin(th)
       X,Y,Z=skin(side*X,Y)
       relief=(.68+1.02*edge+.31*sin(q*pi))
       forpos.append((X,Y,Z+relief))
      row.append(obj.add(forpos,colour))
     if last:obj.join(last,row,side<0)
     last=row
    for start,tip,drop in ([(101,110,1.9),(113,126,1.86),(124,141,3.9),(131,150,3.9)]):
     def wing(x,k,t,q,m,b,a,h):
      p=bounds(start,k)[1];closed=k in ('Blink','Joy')
      y=p+(6.7 if closed else 7.3)*t-drop*m
      if start>=129:y=p+(7.3 if closed else -1.15)*t-3.71*m
      w=(1.-t)**1.06*(5.1 if closed else 8.5)+.055
      return y+(q-.39)*w,2.15+.14*m
     ribbon(side,start,tip,wing,28,5)
   if name=='Violet':
    def arch(x,k,t,q,m,b,a,h):
     inner=(1-t)**2
     y=214.2+9.18*m-5.11*t+(q-.5)*4.55*(m**.67)
     # 一边先挑眉，读书时眉心随上睑沉下；闭眼时避免眉毛随睫毛一起掉到底。
     y+=(5.1+4.15*inner+side*2.8*m)*(k=='Wide')
     y-=(4.5+4.6*inner+1.2*side*t)*(k=='Read')+2.2*(k=='Blink')
     y+=(3.5-6.7*inner-2.4*side*t)*(k in ('Joy','Smile'))
     y-=(3.4+1.9*m)*ease((y-218)/11)
     return y,1.36
    ribbon(side,40,120,arch,53,5)
    ribbon(side,52,112,lambda x,k,t,q,m,b,a,h:(a+(q-.5)*2.65*m-.61*h,2.51),51,4)
   if name=='Line':
    ribbon(side,83,121,lambda x,k,t,q,m,b,a,h:(b-1.21-.11*m+(q-.5)*1.28*m,1.15),29,2)
  yield obj

