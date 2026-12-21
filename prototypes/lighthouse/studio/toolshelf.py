"""绘画工具。笔锋分为毛束、铜口和笔杆，釉面文具分内外两圈，颜料按真实截面成形。"""
from math import pi,sin,cos,sqrt,atan2
from mathutils import Vector
T=2*pi
def laptop(c,g):
    c.section('PortableStudio')
    pc=c.obj(g,'Laptop',p=(-.379,-.285,.405))
    pc.rotation_euler.z=-.19
    for s in (-1,1):
        for t in (-1,1):c.cylinder(pc,'Silicone','Abyss',.011,0,.00395,(s*.117,t*.081,0),16,.00072)
        for j in range(2):
            c.block(pc,'Thunderbolt','Abyss',(s*.149,-.068+.026*j,.009),(.0016,.016,.0051),.00074)
        for j in range(20):
            c.block(pc,'Vent','GraphiteAl',(s*.14,-.07+j*.0058,.0198),(.007,.00145,.0007),.00025,1)
        c.rod(pc,'PivotCapsule','GraphiteAl',(s*.08,-.098,.022),(s*.138,-.098,.022),.0094,22)
        c.rod(pc,'Bearing','Aluminum',(s*.117,-.098,.022),(s*.138,-.098,.022),.0097,22)
    for mat,z,h in [('Aluminum',.008,.0101),('GraphiteAl',.013,.0016),('Aluminum',.0167,.0066)]:
        c.block(pc,'Unibody',mat,(0,0,z),(.298,.207,h),.003,3)
    c.block(pc,'TouchRim','GraphiteAl',(0,.065,.0198),(.107,.0517,.0016),.0007)
    c.block(pc,'Touchpad','Aluminum',(0,.065,.0205),(.105,.05,.00065),.00025)
    c.block(pc,'Keywell','GraphiteAl',(0,-.026,.02),(.267,.107,.002))
    for i,count in enumerate([12,10,9,7,1]):
        span=.0214*count if i<4 else .106
        keys=[(span*(.5-(j+.5)/count),span/count-.0018,j) for j in range(count)]
        if 0<i<4:
            for s in (-1,1):keys.append((s*(span+.258)*.25,(.258-span)*.5-.002,-1))
        elif i==4:
            for s in (-1,1):
                for j in range(3):keys.append((s*(.066+j*.025),.023,-1))
        for x,w,j in keys:
            point=(x,.0208*i-.068,.0226)
            c.block(pc,'Cap','Abyss',point,(w,.0187,.0042),.0018,2)
            if i==4 or j<0:continue
            pts=[(a*.0079,b*.0079,.00216) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            uv=[((j+.5-a*.45)/12,1-(i+.5+b*.45)/5) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            c.mesh(pc,'Legend','Key',pts,[(0,1,2,3)],point,uv)
    hood=c.obj(pc,'Display',p=(0,-.096,.021));hood.rotation_euler.x=.249
    c.block(hood,'Monitor','Aluminum',(0,-.001,.103),(.301,.011,.197),.005)
    c.block(hood,'Bezel','Abyss',(0,.0049,.104),(.297,.0026,.192),.0012)
    c.panel(hood,'Illustration','Screen4',(0,.00632,.102),.282,.173)
    c.sphere(hood,'CameraLens','GraphiteAl',(0,.0065,.194),(.003,.0014,.003),12,8)
    c.sphere(hood,'Glass','Midnight',(0,.00755,.194),(.0016,.0008,.0016),10,6)
def tray(c,g):
    c.section('Gouache')
    palette=c.obj(g,'Palette',p=(.603,-.028,.405))
    # 从指孔轮廓放射至外沿，圆角厚板和拇指孔保留贯通开口。
    pts=[];uvs=[];faces=[];n=64
    for i in range(n):
        a=T*i/n;ca=cos(a);sa=sin(a)
        pt=(.131*ca+.009*sa-.005,.081*sa+.015*cos(2*a)-.013*sin(a*4))
        hole=(.06+.019*ca,.035+.014*sa)
        for z,p in [(.0001,hole),(.0001,pt),(.014,pt),(.014,hole)]:
            pts.append((*p,z));uvs.append((p[0]*1.3,p[1]*3.4))
        for j in range(4):
            k=4*i+j;l=4*i+(j+1)%4
            faces.append((k,(k+4)%(4*n),(l+4)%(4*n),l))
    p=c.mesh(palette,'Pearwood','Pale',pts,faces,uvs=uvs)
    c.bevel(p,.002,3)
    hues=[0x26356c,0x3869a1,0x3b9597,0x839c45,0xeab541,0xec7c3b,0xba3a33,0xfaf0d6]
    for i,(hue,x,y,r) in enumerate(zip(hues,[-.105,-.086,-.056,-.018,.026,.068,.096,-.077],[-.003,-.032,-.053,-.063,-.06,-.039,-.016,.042],[.015,.018,.019,.016,.018,.016,.014,.02])):
        m='Gouache'+str(i)
        c.material(m,hue,.286)
        blob=c.obj(palette,'Daub',p=(x,y,.014))
        blob.rotation_euler.z=i*.687
        vs=[];fs=[];n=21
        for j in range(9):
            t=j/8
            for k in range(n):
                a=T*k/n
                rr=r*(1-.993*t*t)*(1+.061*sin(6*a+4*t)+.057*cos(5*a-t))
                vs.append((rr*cos(a)+.007*t*t,rr*sin(a)*.654+.002*t,.011*t+.0014*sin(a*4+8*t)*sin(pi*t)))
                if j:
                    u=n*j+k;v=n*j+(k+1)%n
                    fs.append((u-n,v-n,v,u))
        fs.append(tuple(range(n*8,n*9)))
        c.mesh(blob,'Pigment',m,vs,fs,smooth=True)
        for j in range(8):
            a=c.rng.uniform(-pi,pi)
            u=x*.786+c.rng.uniform(-.019,.019)
            v=y*.768+c.rng.uniform(-.011,.011)
            if (u-.06)**2+(v-.035)**2>.00106:
                stain=c.sphere(palette,'PigmentTrace',m,(u,v,.01412),(c.rng.uniform(.0012,.0063),.00087,.00032),8,4)
                stain.rotation_euler.z=a
        if i in (1,2,3,4,7):
            for j in range(3):
                pts=[(x*(.75-.102*t)+.0011*j,y*(.79-.092*t)-.002*j+.0022*sin(t*1.6),.01421+j*.0002) for t in range(4)]
                c.cord(palette,'Streak',m,pts,.0008+.0004*j,0)
def brush(c,g,h,k):
    handle=['Vermilion','Walnut','InkWood','Sea','Pale','Midnight','Rubber','Moss'][k%8]
    c.lathe(g,'Handle',handle,[(0,0),(.003,.002),(.004,.02),(.006,h*.58),(.0063,h-.04),(.0058,h-.032)],n=12)
    c.lathe(g,'Ferrule','Brass',[(.006,h-.043),(.0066,h-.042),(.0066,h-.033),(.0074,h-.016),(.0081,h-.002),(.0075,h+.001)],n=16)
    for rise in [-.039,-.036,-.007]:c.torus(g,'Crimp','Gilt',.0068 if rise<-.03 else .00765,.00051,h+rise,n=16,k=5)
    if k==2:
        c.block(g,'WashMop','Fiber',(0,0,h+.019),(.018,.005,.04),.002)
    else:
        tip=.026+.0022*k
        c.lathe(g,'Bristle','Hide' if k%2 else 'Basswood',[(.0073,h),(.0086,h+.005),(.0077,h+.013),(.005,h+tip*.674),(.0011,h+tip),(0,h+tip+.0019)],n=15)
        for j in range(17):
            a=T*j/17
            pts=[(cos(a)*r,sin(a)*r,h+z) for z,r in [(0,.00751),(.005,.00865),(.013,.00776),(tip*.674,.005),(tip,.0011)]]
            c.cord(g,'GuardHair','Pale' if j%4==0 else 'Honey',pts,.000195,0)
def ceramics(c,g):
    c.section('InkAndVarnish')
    for side,x in enumerate((.485,.731)):
        jar=c.obj(g,'BrushPot',p=(x,-.265,.405))
        r,h=(.047,.143) if side else (.056,.156)
        m='GlazeWhite' if not side else 'DeepBlue'
        c.lathe(jar,'WheelThrown',m,[(0,0),(.74*r,0),(.785*r,.003),(.801*r,.011),(.84*r,.018),(.975*r,.056),(.976*r,h-.034),
              (r,h-.014),(r*1.034,h-.005),(r*1.04,h-.002),(.995*r,h),(.914*r,h),(.88*r,h-.006),
              (.892*r,h-.018),(.867*r,h-.046),(.834*r,.037),(.655*r,.022),(0,.021)],n=52)
        for y,R in [(h-.005,r*1.032),(h-.013,r),(.019,.86*r),(.024,.89*r)]:
            c.torus(jar,'Stripe','Gilt' if side or y>h-.01 else 'Glaze',R,.00103,y,n=50)
        for i in range(3):
            c.cord(jar,'Wave','Gilt' if side else 'Glaze',[(.978*r*cos(a*T/120),.978*r*sin(a*T/120),.064+.006*i+.003*sin(a*T/12)) for a in range(120)],.001,1,True)
        for i in range(8):
            a=i*T/8
            motif=c.obj(jar,'Motif',p=(.975*r*cos(a),.975*r*sin(a),.099+.008*sin(3*a)))
            motif.rotation_euler.z=a
            if side:
                v=[(.00048,0,0)]+[(-.000025-.0011*cos(j*T/8)**2,.011*cos(j*T/8)*(1 if j%2==0 else .33),.014*sin(j*T/8)*(1 if j%2==0 else .33)) for j in range(8)]
                c.mesh(motif,'NorthStar','Gilt',v,[(0,j+1,(j+1)%8+1) for j in range(8)])
            else:
                for s in (-1,1):
                    leaf=c.sphere(motif,'Fluke','Glaze',(-.0003,s*.005,0),(.0012,.009,.003),10,6);leaf.rotation_euler.x=s*.51
                c.cord(motif,'Tail','Glaze',[(0,0,-.006),(0,-.001,-.01),(-.0007,-.004,-.013)],.0018)
        for i in range(8 if side else 7):
            a=i*2.4
            rho=.024+.012*sin(i*5.66)
            stick=c.obj(jar,'Tool',p=(.007*cos(a),.007*sin(a),.026))
            c.aim(stick,Vector((rho*cos(a),rho*sin(a),h-.022)))
            length=.211+.024*cos(i*5.03)
            if not side:brush(c,stick,length,i)
            else:
                paint=['Moss','Vermilion','Rubber','Sea','Coral','Glaze','Pale','Pistachio'][i]
                c.cylinder(stick,'Crayon',paint,.0051,0,length,n=6)
                c.lathe(stick,'LeadIn','Basswood',[(.0051,length),(.0014,length+.014)],n=6,smooth=False)
                c.lathe(stick,'Point',paint,[(.0014,length+.014),(0,length+.019)],n=8)
    loose=c.obj(g,'WaterBrush',p=(.467,-.115,.4135))
    c.aim(loose,Vector((-.123,.163,0)))
    brush(c,loose,.189,2)
