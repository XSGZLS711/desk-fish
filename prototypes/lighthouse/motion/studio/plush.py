"""小鲸与软墩。原生棉布裁片在 Blender 内独立可选，腹线和围缝沿共享版型拼合。"""
from pathlib import Path
from math import pi, tau, sin, cos, sqrt, hypot, exp, atan2, acos
import sys
from mathutils import Vector

if str(Path(__file__).parent) not in sys.path:
    sys.path.insert(0,str(Path(__file__).parent))
from textile import Atelier,clamp,ease,curve

YAW=atan2(.907,-.42)
C,S=cos(YAW),sin(YAW)
FRONT=.494
RAISE=.053
A,B=.174,.137

def crown(x,z):
    return .057*(sqrt(max(0,1-(x*x+z*z)/(.226**2)))-1)

def surface(u,b,d=0):
    # 手指按压区严格保持约定的椭球曲率。下半身有独立的奶白夹棉层，落于墩顶弧面。
    x=(A+d)*cos(u)*cos(b)
    z=(B+d)*sin(u)*cos(b)
    y=.117+(.153+d)*sin(b)
    cap=crown(C*x+S*z-.054,-S*x+C*z-.016)-.0011
    if b<0:
        # 里腹用半个较扁的弧面收底，在绳圈中央才压实，让两边保留柔软的收边。
        h=-sin(b);edge=.117+RAISE*(1-ease(.116/.201))
        x-=.009*(1-ease(.116/.201)+.39*h)
        pad=crown(C*x+S*z-.054,-S*x+C*z-.016)+RAISE
        y=max(pad-.00062,edge+(pad-edge)*h-.009*h*h+d*sin(b))
        return x,y,z
    # 底部圆角向后收，前额保留解析曲面，承压区不变。
    k=1-ease((y-.001)/.201)
    x-=.009*k
    return (x,y+RAISE*k,z)

def belt(a):
    return -.337+.264*cos(a-FRONT)+.108*cos(2*(a-FRONT))-.044*sin(a-FRONT)**4

def detail(a,b,u,v):
    return [a+(b-a)*i/u for i in range(u+v)]

def sign(x):
    return 'Left' if x<0 else 'Right'

def fabric_set(w):
    return {
      'denim':w.mat('Denim',0x4058ab,.936,0,'velour',.85),
      'selvedge':w.mat('Edge',0x505fa2,.91,0,'knit',.4),
      'fin':w.mat('Fin',0x41529f,.904,0,'velour',.84),
      'milk':w.mat('Vanilla',0xffefd7,.847,0,'knit',.55),
      'ridge':w.mat('Belly_Rib',0xdab999,.87),
      'flax':w.mat('Flax',0xffdaa0,.81,0,'knit',.36),
      'gold':w.mat('Ochre',0xcc772a,.845,0,'knit',.5),
      'lemon':w.mat('Saffron',0xf5ad41,.862,0,'knit',.87),
      'blue':w.mat('BlueThread',0x374980,.86),
      'eye':w.mat('GlassBead',0x16111f,.158,.14),
      'spark':w.mat('Spark',0xfff3d8,.26),
      'smile':w.mat('Embroidery',0x221b39,.89),
    }

def hide(w,body,p,prefix):
    w.section('Skin')
    def top(u,v):
        a=tau*u
        return surface(a,pi/2+(belt(a)-pi/2)*v)
    w.panel(prefix+'Back',body,p['denim'],144,49,top,(8,2.8))
    n=52
    def lower(u,v):
        a=tau*u
        x=belt(a)*(1-v)-pi*.5*v
        rib=.00242*cos(n*(a-FRONT))-.00076*cos(2*n*(a-FRONT))
        return surface(a,x,(rib+.00017)*sin(pi*v)**.65)
    w.panel(prefix+'Breast',body,p['milk'],n*7,21,lower,(18,4))
    w.rope(prefix+'BellyWelt',body,p['blue'],lambda u:surface(tau*u,belt(tau*u),.0005),.00147,112,7)
    ribs=[]
    for j in range(n):
        a=FRONT+(j+.5)*tau/n
        ribs.append([surface(a+0*u,belt(a)*(1-u)-.978*u,-.00275*sin(pi*u)**.75)
                     for u in detail(0,1,10,1)])
    w.piping(prefix+'BellyTucks',body,p['ridge'],ribs,.00067,5)
    seams=[]
    for j in range(124):
        a=j*tau/124
        seams.append([surface(a+u*.026,belt(a+u*.026)+.022,.00038) for u in [0,.5,1]])
    w.piping(prefix+'BackStitch',body,p['blue'],seams,.00043,4)
    # 前后两片剪裁沿中线平收。此处让掌心区域维持平整，避免线结顶出。
    w.rope(prefix+'CrownFold',body,p['blue'],lambda t:surface(FRONT,.29+.744*t,.00002),.00036,35,5)
    locks=[]
    for j in range(15):
        b=.32+.044*j
        locks.append([surface(FRONT-.008+t*.016,b+t*.011,.00052+.00041*sin(pi*t)) for t in detail(0,1,5,1)])
    w.piping(prefix+'CrownTucks',body,p['blue'],locks,.00024,5)
    # 贴近轮廓的短绒纤维独立建模，避开指腹和眼睛区域。
    import random
    rng=random.Random(197)
    fibers=[];faces=[];uv=[]
    for i in range(14500):
        a=tau*rng.random()
        b=belt(a)+.008+(1.037-belt(a))*rng.random()
        if (cos(a-FRONT)>.71 and b<.25) or (cos(a-FRONT-1.336)>.921 and -.16<b<.42):continue
        h=rng.uniform(.00062,.00172)
        q=Vector(surface(a,b,-.00012));k=len(fibers)
        t=Vector((-.00036*sin(a),0,.00036*cos(a)))
        d=Vector(surface(a+.005*sin(i*3.75),b-.0028,h))
        fibers.extend([q+t,q-t,d]);faces.append((k,k+1,k+2));uv.append([(0,0),(1,0),(1,1)])
    fur=w.mesh(prefix+'BrushedPile',body,p['denim'],fibers,faces,uv)
    fur.data.normals_split_custom_set_from_vertices([Vector(w.ctx.xyz(x/A**2,(y-.118)/.153**2,z/B**2)).normalized() for x,y,z in fibers])
    # 后脑收省线。
    ridges=[]
    for j in range(25):
        h=-.16+j*.038
        ridges.append([surface(FRONT+pi,h+s*.019,.00067) for s in [0,.5,1]])
    w.piping(prefix+'Darts',body,p['selvedge'],ridges,.00067,5)

def patch(w,body,p,prefix,s):
    w.section('Mending')
    root=w.node(prefix+'SunPatch'+sign(s),body)
    a0=FRONT+s*1.393
    def point(a,r,offset):
        def radius(angle):
            t=acos(clamp(cos(5*angle),-1,1))/5
            return .046*.023*sin(pi/5)/(.023*sin(pi/5-t)+.046*sin(t))
        d=.25*(radius(a-.047)+2*radius(a)+radius(a+.047))
        return surface(a0+s*r*d*sin(a-.288)/.153,.151+r*d*cos(a-.288)/.117,offset)
    w.panel(prefix+sign(s)+'Flannel',root,p['lemon'],80,9,
          lambda u,v:point(u*tau,v,.002+.0017*cos(v*pi*.5)),(3,1.7),reverse=s>0)
    w.rope(prefix+sign(s)+'StarBorder',root,p['gold'],lambda u:point(tau*u,1,.0011),.00118,70,6)
    # 星尖补针有意留少许拉紧的长短差，外围压线均贴在曲面上。
    crosses=[];threads=[]
    for k in range(5):
        theta=tau*k/5
        for turn in (-1,1):
            crosses.append([point(theta+turn*(u-.5)*.301,.703+.391*u,.0028-.0027*u+(.0031+.00074*turn)*sin(pi*u))
                            for u in detail(0,1,8,1)])
        for j in range(3):
            a=theta+.27+j*.274
            threads.append([point(a+u*.13,.81,.00358+.00047*sin(pi*u)) for u in detail(0,1,4,1)])
    w.piping(prefix+sign(s)+'CrossStitches',root,p['flax'],crosses,.00132,7)
    w.piping(prefix+sign(s)+'Running',root,p['gold'],threads,.00071,5)

def expression(w,body,p,prefix,s):
    w.section('Face')
    a=FRONT+s*.559;b=.226
    name=prefix+sign(s)
    eye=w.node(name+'Eye',body,surface(a,b,-.0014),atan2(B*cos(a),A*sin(a)))
    w.ball(name+'Button',eye,p['eye'],(0,0,0),(.0112,.0119,.0081),24)
    w.ball(name+'CatchLight',eye,p['spark'],(-.0038,.0043,.00755),(.00235,.00242,.00116),10)
    w.ball(name+'Pinpoint',eye,p['spark'],(.0043,-.0035,.0075),(.0013,.0014,.00084),8)
    lash=w.rope(name+'Arc',body,p['smile'],lambda u:surface(a+.26*(u-.5),b-.032+.078*sin(pi*u),.0028),
          lambda u:.0014+.00183*sin(pi*u),18)
    lash.location=w.ctx.xyz(-.021*cos(a),0,-.021*sin(a))
    w.rope(name+'Smile',body,p['smile'],lambda u:surface(FRONT+s*.202*u,.108+.072*u*u,.0022),.00176,17,7)
    # 线头用一段暗色回针收住笑窝。
    w.ball(name+'Dimple',body,p['smile'],surface(FRONT+s*.202,.18,.0021),(.00194,)*3,9)

def petal(w,parent,p,name,path,width,depth,tone='fin',seam=True,rest=None):
    def ring(t,a):
        ctr=curve(path,t)
        tangent=(curve(path,min(1,t+.001))-curve(path,max(0,t-.001))).normalized()
        axis=Vector((0,0,1)).cross(tangent).normalized()
        z=tangent.cross(axis)
        size=max(0,sin(pi*t))**.62*(.792+.424*t)
        part=ctr+axis*(width*size*cos(a))+z*(depth*size*sin(a))
        return part if rest is None else rest(t,part)
    w.panel(name,parent,p[tone],18,22,lambda u,v:ring(v,u*tau),(3,2))
    if seam:
        w.piping(name+'Edging',parent,p['blue'],[[ring(t,a) for t in detail(0,1,16,1)] for a in [0,pi]],.00092,5)
def fins(w,body,p,prefix):
    w.section('Flukes')
    for s in [-1,1]:
        u=FRONT+s*1.404
        start=surface(u,-.365,-.001)
        group=w.node(prefix+sign(s)+'Fin',body,start)
        def fin(out,down,back):
            return (out*cos(u)-back*s*sin(u),down,out*sin(u)+back*s*cos(u))
        def tuck(t,v):
            q=Vector(start)+v
            pad=crown(C*q.x+S*q.z-.054,-S*q.x+C*q.z-.016)+RAISE
            q.y=max(pad+(.00052 if s>0 else .0052),q.y-(.033 if s>0 else .046)*ease(t/.71))
            return q-Vector(start)
        petal(w,group,p,prefix+sign(s)+'Mitten',[fin(-.013,.006,-.014),fin(.007,-.001,.007),fin(.017,-.013,.036),fin(.014,-.018,.069)],.023,.015,rest=tuck)
    # 尾柄渐细后翻，尾叶有独立的饱满绒边，末梢围绕两侧略错开。
    tail=w.node(prefix+'Tail',body,(-.089,.111,-.043))
    neck=[(.027,.023,0),(-.027,.017,-.014),(-.062,.024,-.028),(-.091,.058,-.04),(-.099,.1,-.044)]
    def stalk(t,a):
        core=curve(neck,t)
        tangent=(curve(neck,min(1,t+.001))-curve(neck,max(0,t-.001))).normalized()
        x=Vector((0,0,1)).cross(tangent).normalized();z=tangent.cross(x)
        size=.076-.052*ease(t)
        return core+size*(x*cos(a)+z*(1.02*sin(a)))
    w.panel(prefix+'Peduncle',tail,p['denim'],36,28,lambda u,v:stalk(v,u*tau),(4,4),cap=True)
    for side in [-1,1]:
        w.rope(prefix+sign(side)+'TailGusset',tail,p['blue'],lambda u:stalk(u,pi/2*side),.00112,20,5)
        petal(w,tail,p,prefix+sign(side)+'Fluke',[(-.093,.058,-.044),(-.104+side*.008,.096,-.05-side*.016),
            (-.112+side*.018,.122,-.057-side*.042),(-.112+side*.032,.154+.006*side,-.062-side*.069)],.036,.027,
            'denim' if side<0 else 'fin')
def whale(w,root,p,prefix=''):
    body=w.node(prefix+'Stuffing',root)
    hide(w,body,p,prefix)
    for s in [-1,1]:
        if s>0:patch(w,body,p,prefix,s)
        expression(w,body,p,prefix,s)
    fins(w,body,p,prefix)
    return body

def pouf(w,root,h):
    w.section('Ottoman')
    blue=w.mat('MarineCord',0x526c9d,.89,0,'knit',.56)
    dark=w.mat('Foot',0x283448,.77,0,'velour')
    linen=w.mat('FlourSack',0xffe5cd,.909,0,'canvas',.63)
    pale=w.mat('CottonRope',0xebb880,.85,0,'knit',.51)
    rope=w.mat('RopeShade',0xc78d55,.86,0,'knit',.47)
    def edge(u,v):
        a=u*tau;k=ease(v)
        bead=(.5+.5*cos(a*63+.08*sin(pi*v)))**.5
        r=.215+.034*sin(v*pi)**.63+.0076*bead-.0008*cos(a*4+v*pi)
        return (r*cos(a),.011+(h-.093)*v,r*sin(a))
    w.panel('Corduroy',root,blue,378,16,edge,(27,4),reverse=True,cap=True)
    w.ball('FeltFoot',root,dark,(0,.019,0),(.216,.019,.216),52,(8,2))
    # 叠层面芯、均分的包子褶、弧面接触色交由运行时沿实际形状补上。
    pad=w.node('Pad',root,(0,h-.057,0))
    def pillow(u,v):
        a=tau*u;b=pi*(.5-v)
        t=cos(b)*.226
        pinch=(.5+.5*cos(18*a))**5*ease((t-.145)/.068)
        r=t-.0042*pinch
        return r*cos(a),(.057-.009*pinch)*sin(b),r*sin(a)
    w.panel('TuftedTop',pad,linen,180,32,pillow,(22,5))
    for name,y in [('FootBand',.018),('SeatBand',h-.088)]:
        g=w.node(name,root,(0,y,0))
        w.rope(name+'Cord',g,rope,lambda u:(.222*cos(u*tau),0,.222*sin(u*tau)),.009,120,7)
        for k in range(3):
            def lay(u):
                a=tau*u
                b=71*a+tau*k/3
                r=.226+.0045*cos(b)
                return r*cos(a),.0045*sin(b),r*sin(a)
            w.rope(name+'Ply'+str(k),g,pale if k<2 else rope,lay,.0055,426,6)

def build(ctx):
    w=Atelier(ctx)
    spot=ctx.layout['plush']
    h=spot['y']
    ottoman=w.node('Pouf',p=(spot['x'],0,spot['z']))
    pouf(w,ottoman,h+RAISE)
    w.section('Companion')
    root=w.node('Companion',p=(spot['x']-.054,h,spot['z']-.016),yaw=YAW)
    whale(w,root,fabric_set(w))
