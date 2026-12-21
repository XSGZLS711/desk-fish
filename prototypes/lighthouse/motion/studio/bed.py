"""床舱、地毯和两只床头抱枕的原生装配入口。沿局部 X 排列床头、床尾，局部 Z 指向屋内。"""
from math import cos,sin,pi,tau,sqrt
from joinery import Berth,swatch
from berth import frame,arch,curtains,cabin,lamp
from bedcloth import mattress,pillows,scarf,blanket,pad
from textile import ease,curve
from mathutils import Vector

def carpet(w):
    w.section('Carpet')
    p=w.ctx.layout['rug']
    g=w.node('Carpet',p=(p['x'],0,p['z']))
    R=p['r']
    top=w.mat('SeaRug',0xffffff,.94)
    swatch(top,w.picture('rug'))
    w.disc('Felt',g,w.ink,(0,.0036,0),R-.001,.0069,n=128)
    # 按真实半径展开圆毯，短绒只影响边缘小范围。底毡与双股辫分开。
    n=152
    loops=[.18,.44,.71,.906,.969,.984,.994,.997]
    verts=[(0,p['y'],0)]
    faces=[];uv=[]
    for j,r in enumerate(loops):
        height=p['y']+.0006*ease((r-.98)/.014)
        for i in range(n):
            a=i*tau/n
            verts.append((R*r*cos(a),height,R*r*sin(a)))
            k=j*n
            f=(k+1+i,k+1+(i+1)%n)
            if j:faces.append((f[0],f[0]-n,f[1]-n,f[1]))
            else:faces.append((0,f[1],f[0]))
    for f in faces:uv.append([(.5+verts[i][0]/(2*R),.5-verts[i][2]/(2*R)) for i in f])
    w.mesh('Loops',g,top,verts,faces,uv)
    for i in [0,1]:
        def twist(t):
            a=tau*t;b=148*a+pi*i
            r=R-.003+.0032*cos(b)
            return r*cos(a),.0053+.00164*sin(b),r*sin(a)
        w.rope('Cable'+str(i),g,w.knot if i else w.ivory,twist,.003,888,5)
    w.rope('ChainStitch',g,w.cord,lambda t:((R-.014)*cos(t*tau),.008,(R-.014)*sin(t*tau)),.0016,164,5)

def companions(w,body):
    w.section('BedToys')
    gold=w.mat('Dandelion',0xffb443,.863,0,'velour',.6)
    detail=w.mat('Seed',0x342338,.584)
    blue=w.mat('WhaleBlue',0x4a6ab2,.863,0,'velour',.8)
    pink=w.mat('Blush',0xdf868d,.893,0,'knit',.4)
    b=w.ctx.layout['bed']
    def point(name):
        x,y,z=w.ctx.layout['contact']['bed'][name]
        return z-b['z'],y,b['x']-x
    star=w.node('Polaris',body,point('star'),.46)
    star.rotation_euler[0]=-.16
    star.rotation_euler[1]=.214
    def puff(a,v):
        r=(.146+.033*cos(5*a)-.006*cos(10*a))*sin(pi*v)
        return pad(star,(r*sin(a),r*cos(a),.071*cos(pi*v)*(1+.007*sin(18*a))))
    w.panel('Star',star,gold,65,20,lambda u,v:puff(u*tau,v),(8,3))
    w.rope('GoldStitch',star,w.cord,lambda t:puff(t*tau,.5),.0026,90)
    for j in [0,1]:
        w.ball('PolarisEye'+str(j),star,detail,(.042*(2*j-1),.006,.068),(.0068,.0081,.005),12)
    w.rope('PolarisSmile',star,detail,[(-.021,-.007,.07),(0,-.019,.071),(.021,-.006,.07)],.00187)
    # 床上小鲸另有一条更短的尾巴与绣腮红，造型和门口互动鲸各自独立。
    toy=w.node('Dreamer',body,point('whale'),-.391)
    toy.location.z-=.022
    def skin(u,v):
        a=u*tau;b=pi*(.5-v)
        return pad(toy,(.136*cos(a)*cos(b),.139*sin(b),.126*sin(a)*cos(b)))
    def belly(v):return .56+.07*cos(v*tau)
    w.panel('DreamBlue',toy,blue,56,19,lambda u,v:skin(u,v*belly(u)),(8,3))
    w.panel('DreamCream',toy,w.ivory,56,14,lambda u,v:skin(u,belly(u)+(1-belly(u))*v),(8,3))
    w.rope('DreamSeam',toy,w.knot,lambda u:skin(u,belly(u)),.0017,56)
    for j in [0,1]:
        s=2*j-1
        name='Dream'+str(j)
        w.ball(name+'Eye',toy,detail,(s*.052,.02,.115),(.0085,.009,.006),14)
        w.ball(name+'Highlight',toy,w.ivory,(s*.052-.002,.024,.12),(.0023,)*3,8)
        spot=w.ball(name+'Cheek',toy,pink,(s*.082,-.003,.1),(.016,.008,.008),12)
        spot.rotation_euler[2]=s*.54
        w.ball(name+'Fin',toy,w.braid,(s*.122,-.044,.029),(.031,.02,.053),16)
        fin=w.ball(name+'Fluke',toy,w.braid,(.155+s*.023,.083,-.034),(.026,.052,.026),14)
        fin.rotation_euler[1]=.53*s
        w.rope(name+'Jet',toy,w.ink,[(0,.131,0),(.008*s,.156,0),(.026*s,.16,0)],.0049,12)
        w.ball(name+'Drop',toy,blue,(.026*s,.16,0),(.009,.011,.009),10)
    w.rope('DreamTail',toy,w.braid,[(.087,-.034,-.027),(.14,-.014,-.038),(.154,.058,-.035)],lambda t:.046-.032*t,19,13)
    w.rope('DreamSmile',toy,detail,[(-.019,.004,.126),(0,-.004,.127),(.019,.004,.126)],.0016,14)

def build(ctx):
    w=Berth(ctx)
    b=ctx.layout['bed']
    suite=w.node('Suite',p=(b['x'],0,b['z']),yaw=-pi/2)
    frame(w,suite)
    arch(w,suite)
    curtains(w,suite)
    cabin(w,suite)
    lamp(w,suite)
    mattress(w,suite)
    pillows(w,suite)
    scarf(w,suite)
    blanket(w,suite)
    companions(w,suite)
    carpet(w)
