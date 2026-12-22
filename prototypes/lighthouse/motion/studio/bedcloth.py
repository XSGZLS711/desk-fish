"""船舱卧铺。沿被头、被尾及两条侧裁片合缝，压褶的弧线保留在母工程中。"""
from math import sin,cos,pi,tau,exp,sqrt,atan2
from textile import ease,clamp
from mathutils import Vector

def bell(x,r):
    return exp(-(x/r)**2)

def surface(a,t):
    # 同一床单的坐标。织物褶皱保留原始位置，底面落在这里的软枕局部压扁。
    bundle=.006*cos(8*a-2*t)+.004*sin(22*a+4*t)+.003*cos(53*a-t)*abs(t)
    pinch=.007*bell(a-.345-.19*t,.032)*bell(t-.13,.31)+.004*bell(a+.508-.16*t,.05)
    return .325+.006*sin(a*12+6*t)+bundle-pinch-.014*bell(abs(a)-.83,.034)

def pad(node,pt):
    rot=node.rotation_euler.to_matrix()
    corner=rot@Vector((pt[0],-pt[2],pt[1]))
    point=corner+node.location
    d=surface(point.x,-point.y)-point.z
    if d<-.012:return pt
    corner.z+=max(0,.5*(d+sqrt(d*d+.000012))+.00035)
    q=rot.transposed()@corner
    return q.x,q.z,-q.y

def mattress(w,bed):
    w.section('Ticking')
    base=w.node('FeatherBed',bed)
    w.board('Feather',base,w.ivory,(-.005,.25,0),(1.636,.093,1.092),.044)
    def ticking(u,v):
        a=(u-.5)*1.66
        t=(v-.5)*1.395
        edge=ease((abs(t)-.508)/.088)
        d=clamp((abs(t)-.508)/.088)*pi/2
        sign=1 if t>0 else -1
        bundle=.006*cos(8*a-2*t)+.004*sin(22*a+4*t)+.003*cos(53*a-t)*abs(t)
        z=sign*(min(abs(t),.508)+.077*sin(d)+edge*bundle*.73)
        y=surface(a,t)-.077*(1-cos(d))-max(0,abs(t)-.596)*.345
        y+=.0038*edge*sin(a*31+7*t)
        return a,y,z
    w.panel('FittedSheet',base,w.sheet,79,56,ticking,(2.19,1.81),cyclic=False,reverse=True)
    for k in [0,1]:
        end=str(k)
        w.rope('SideSeam'+end,base,w.braid,lambda u:ticking(u,k),.0034,68,6)
        def foot(u,v):
            x,y,z=ticking(k,u)
            return x+(k-.5)*.013*sin(pi*v),y*(1-v)+.218*v,z
        w.panel('EndHem'+end,base,w.ink,52,4,foot,(8,1),cyclic=False,reverse=not k)
        w.rope('EndSeam'+end,base,w.braid,lambda t:ticking(k,t),.004,60,6)

def pillows(w,bed):
    w.section('Pillows')
    x,y,z=w.ctx.layout['contact']['bed']['pillow']
    b=w.ctx.layout['bed']
    pillow=w.node('HeadRest',bed,(z-b['z'],.312,b['x']-x))
    def tuft(u,v,side):
        a=2*u-1;t=2*v-1
        radial=max(0,(1-a*a)*(1-t*t))
        sew=.005*sin(a*23+3*t)*t**6+.0039*cos(29*t+a)*a**6
        fold=.0034*radial*sin(a*33+t*4)*t**4-.0032*radial*cos(t*28-a*3)*a**4
        h=.041+(.098 if side>0 else -.047)*radial**.46+sew+fold
        xyz=.248*a*(1-.119*t**4),h,.324*t*(1-.096*a**4)
        return pad(pillow,xyz) if side<0 else xyz
    for s,name in [(1,'PillowFace'),(-1,'PillowBack')]:
        w.panel(name,pillow,w.ivory,36,42,lambda u,v:tuft(u,v,s),(7,9),cyclic=False,reverse=s==1)
    for i in [0,1]:
        w.rope('CaseTape'+str(i),pillow,w.knot,lambda t:tuft(t,i,0),.0045,38)
        w.rope('CasePipe'+str(i),pillow,w.knot,lambda t:tuft(i,t,0),.0045,38)
    # 小枕靠墙摆，不压过散发。独立腰带、外滚绳和绞皱面。
    cushion=w.node('ReadingCushion',bed,(-.524,.457,-.369),.276)
    cushion.rotation_euler[0]=.205
    def rib(u,v):
        a=tau*u
        ridge=1-.16*abs(cos(a*2))**3
        length=.158*ridge*sin(pi*v)
        return pad(cushion,(length*cos(a),1.18*length*sin(a),.089*cos(pi*v)))
    w.panel('StripedCase',cushion,w.sheet,54,22,rib,(1.3,.68),reverse=True)
    w.rope('StripedPiping',cushion,w.braid,lambda u:rib(u,.5),.0046,64)

def scarf(w,bed):
    w.section('Throw')
    cover=w.node('KnittedThrow',bed)
    def beach(u,v):
        # 从垂落的流苏上沿织到床面。纹路方向在折角内外连续。
        path=v*.803
        angle=clamp((path-.151)/.123)*pi/2
        rip=.014*sin(13*u+3.2*v)+.006*cos(34*u+4*v)+.005*cos(9*u+v)+.0014*cos(87*u+2.6*v)
        x=.456+.298*(u-.5)+.023*sin(5.2*v+u*2)+.008*cos(6*u)*v
        z=.535+(.132+rip+.007*sin(7*u+4*v))*cos(angle)-max(0,path-.274)
        y=.116+min(.151,path)+.083*sin(angle)
        y+=(.01*sin(13*u)+.006*cos(27*u+.3))*bell(path,.136)
        y+=ease((path-.17)/.099)*(.55*rip+.007*sin(8*v-u*6)+.006*bell(v-.59,.054))
        # 顶边跟随床面，只让针脚、折角和边沿凸起，避免整幅毯子漂在床上。
        flat=surface(x,z)+.0027+.004*(1+sin(u*18+6*v))+.005*bell(v-.59,.054)
        y+=(flat-y)*ease((path-.266)/.092)
        return x,y,z
    w.panel('CableKnit',cover,w.knot,66,48,beach,(2.45,6.81),cyclic=False)
    for side in [0,1]:
        w.rope('Chain'+str(side),cover,w.ivory,lambda v:beach(side,v),.0042,45,7)
    for i,t in enumerate([0,.009,.017,.972,1]):
        w.rope('Rim'+str(i),cover,w.ivory,lambda u:beach(u,t),.0038,42)
    # 同一针道上细线交叉绕编，沿角度自然弯向被尾。
    yarns=[]
    for i in range(18):
        for spin in [0,1]:
            line=[]
            for j in range(84):
                v=.659*j/83
                a=(i+.5+.19*cos(tau*v*18+pi*spin))/18
                x,y,z=beach(a,v)
                t=ease((v-.185)/.171)
                d=.0014+.0011*sin(tau*v*18+pi*spin)
                line.append((x,y+d*t,z+d*(1-t)))
            yarns.append(line)
    w.piping('WovenCable',cover,w.ivory,yarns,.00123,4)
    tails=[]
    for k in range(29):
        x,y,z=beach((k+.5)/29,0)
        w.ball('Bobble'+str(k),cover,w.knot,(x,y-.006,z),(.0055,.008,.0055),8)
        for s in [-1,-.33,.34,1]:
            tails.append([(x+s*(.002+.003*t)+.004*sin(k*2+t*3)*t+.004*sin(k*5.1+t*.7)*t,y-.007-(.051+.009*cos(1.47*k)+.003*sin(s*k))*t,
                z+.004*sin(k+t*3+s)) for t in [0,.2,.45,.76,1]])
    w.piping('Fringe',cover,w.knot,tails,.00163,5)

# 动态被覆用同一份 UV 定位点，原生静态层保持在床尾折起的位置。
def envelope(u,v):
    shoulder=.593
    x=shoulder+u*(.774-shoulder)+.011*sin(7.1*v+.21)*(1-u)**3
    z=.142+(2*v-1)*.414+.015*sin(9*u+2*v)
    drape=.007*sin(14*u+4*v)+.009*sin(43*v+4*u+.93*cos(8*u))+.003*cos(52*u-9*v)
    y=.367+drape+.0085*sin(10*pi*u)+.022*bell(x-.445,.171)*bell(z-.317,.237)
    y+=.0047*sin(6*pi*u+6*v)*bell(v-.5,.28)
    return x,y,z

def pattern(kind,a,b):
    u=a*.144 if kind=='Turn' else 0 if kind=='HeadHem' else 1 if kind=='FootHem' else a
    v=0 if kind=='FarHem' else 1 if kind=='NearHem' else b
    x,y,z=envelope(u,v)
    lift=.003+.018*sin(pi*u/.144) if u<.144 else 0
    if kind=='Turn':
        y+=.003+.018*sin(pi*a)
        x-=.004*sin(pi*a)
    elif kind=='HeadHem':
        x-=.009*sin(pi*a);y+=.004-a*.058
    elif kind=='FootHem':
        x+=.007*sin(pi*a);y-=.054*a
    elif kind in ('NearHem','FarHem'):
        y+=(lift+.002)*(1-b)-.061*b
        z+=.005*sin(pi*b)*(1 if kind=='NearHem' else -1)
    elif kind=='Liner':
        y-=.039+.003*cos(v*pi)
        z-=.011*(2*v-1)
    return x,y,z

def blanket(w,bed):
    w.section('Quilt')
    quilt=w.node('Quilt',bed)
    for name,mat,cols,rows,rev in [
      ('Top',w.sheet,62,46,True),('Turn',w.braid,13,46,True),
      ('HeadHem',w.ink,6,46,False),('FootHem',w.ink,6,46,True),
      ('FarHem',w.braid,62,6,False),('NearHem',w.braid,62,6,True),
      ('Liner',w.ivory,28,23,False)]:
        obj=w.panel('Fold_'+name,quilt,mat,cols,rows,lambda a,b:pattern(name,a,b),
                    (1.25,1.125),cyclic=False,reverse=rev)
        obj['cut']=name
