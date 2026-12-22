"""远湾小镇、潮沟、防波堤和来往帆船。山层背面与岬角岸线均收入海中。"""
from loft import section,ring_pts,pi,tau,sin,cos,sqrt,soft,hypot
from dyes import flat
from random import Random

def bluffs(c,g):
    for i in [0,1]:
        # 一道完整山脊，背光面的起伏与向海一侧不同。首尾、前坡和背坡全在潮下。
        def hill(u,v):
            f=v*2
            top=2.393+.31*cos(14*u)+.217*sin(26*u)+.065*cos(83*u)+.044*sin(165*u)+.146*cos(31*u+i*2.4)-i*.16
            ridge=top*(1-soft((u-.51-.14*i)/(.49-.14*i)))*soft(u/.063)
            height=(1-abs(f-1)**1.25)*(1+.042*sin(49*u+21*v)*sin(pi*f))
            x=-13+(17.41-i*1.94)*u-3.65*(1-soft(u/.158))
            z=-16.13+i*2+.46*sin(7*u)-v*4.39+.221*sin(u*39+13*v)
            return x,-.063+ridge*height,z
        c.grid(g,'Ridge%d'%i,'Haze%d'%i,164,14,hill)

def house(c,group,i,mat,roof,w,h,rng):
    # 两侧山墙、屋瓦和檐槽以同一屋脊宽度裁接。
    side=w*.395
    v=[(x,y,z) for z in [-side,side] for x,y in [(-w/2,-.117),(w/2,-.117),(w/2,h),(0,h+w*.291),(-w/2,h)]]
    f=[(4,3,2,1,0),(5,6,7,8,9)]
    for j in range(5):
        p=(j+1)%5
        f.append((j,p,5+p,5+j))
    c.mesh(group,'Gable',mat,v,f,bevel=.004)
    c.box(group,'Cellar','Reef2',(0,-.042,0),(w+.021,.136,w*.808),.005)
    for s in [-1,1]:
        board=c.frame(group,'Slope',(.258*w*s,h+w*.141,0),roll=-s*.517)
        c.box(board,'Tiles',roof,(0,0,0),(w*.641,.032,w*.969),.005,axis=2)
        c.tube(group,'Eaves',roof,[(s*w*.537,h-.016,-w*.482),(s*w*.537,h-.016,w*.482)],.015,6)
        c.tube(group,'Gutter','Night',[(0,h+.298*w,.48*w),(s*w*.537,h-.016,w*.48)],.009,5)
        if i<5:
            for j in range(1,4):
                c.tube(board,'TileEnd',roof,[(s*.143*w*(j-2),.016,z*w) for z in [-.485,.485]],.005,4)
    c.tube(group,'RidgeCap',roof,[(0,h+w*.294,-w*.489),(0,h+w*.294,w*.489)],.016)
    if i%3:
        c.box(group,'Chimney',mat,(.17*w,h+w*.235,.04),(.045,.114,.045))
        c.box(group,'ChimneyTop',roof,(.17*w,h+w*.235+.057,.04),(.061,.016,.058))
    c.box(group,'Door','Night',(0,.076,w*.409),(.064,.148,.021))
    c.box(group,'Canopy',roof,(0,.15,w*.433),(.093,.016,.058))
    c.box(group,'Loft','PortLight' if rng.random()>.56 else 'Night',(0,h+.026,w*.407),(.034,.046,.012))
    for s in [-1,1]:
        x=s*w*.299;y=h*.591
        c.box(group,'Trim','Night',(x,y,w*.401),(.081,.108,.015))
        c.box(group,'Shutter','PortLight' if rng.random()>.24 else 'Night',(x,y,w*.417),(.058,.088,.017))
        c.box(group,'Stile','Night',(x,y,w*.425),(.006,.09,.015))
        c.box(group,'Sill',mat,(x,y-.052,w*.42),(.087,.012,.024))
        c.box(group,'SideTrim','Night',(s*w*.51,y,.045),(.012,.086,.071))
        c.box(group,'Glow','PortLight' if rng.random()>.43 else 'Night',(s*w*.52,y,.045),(.012,.068,.05))

def port(c,g,rock,rng):
    shore=lambda x:-8.025+.38*cos(2*x)+.238*sin(3*x)
    altitude=lambda x,z:.24+(-x-2)*.13+max(0,-z-8)*.154
    reef=['Reef0','Reef1','Reef2','Reef3']
    def cape(u,v):
        entry=1-soft(u/.125)
        back=soft((v-.75)/.25)
        head=soft((u-.945)/.055)
        x=-9.68+7.46*u-v*1.37*u**5-entry*(1.39+.29*sin(v*12)+.164*cos(v*18))+.193*head
        z=shore(x)-v*5.87-back*(1.13+.229*cos(x*3.4))
        h=altitude(x,z)+.043*cos(x*7.1+v*7)+.031*sin(11.1*x-v*27)
        weight=soft(v/(.113+.106*entry))*(1-entry)*(1-back)*(1-head)
        return x,-.071+h*weight*(1+.13*entry*(sin(27*v+u*9)+.37*cos(12*v-u*25))),z
    land=c.grid(g,'Headland','Reef1',108,29,cape)
    land.modifiers.new('Coastline','SOLIDIFY').thickness=.086
    def shrub(x,y,z,r):
        # 灌木背后穿插树干，单株有三蓬分叉的小树冠。
        c.lathe(g,'Trunk','Night',(x,y,z),[(r*.151,-r*.89),(r*.109,r*.473)],7)
        for k in range(3):
            a=k*tau/3;w=r*(.549+.27*rng.random())
            rock(c,g,rng,(x+cos(a)*r*.43,y+(.66-.173*k)*r,z+sin(a)*r*.447),(w,w*1.077,w),rng.choice(['Grove','BayLeaf','Palm']),a,6)
    for j in range(3):
        x=-1.86-j*.34
        for i in range(9):
            w=rng.uniform(.309,.47);h=rng.uniform(.211,.384)
            x-=w+rng.uniform(.178,.36)
            z=-8.68-j*1.13-rng.uniform(0,.449)
            height=altitude(x,z)+rng.random()*.065
            rock(c,g,rng,(x,height*.41,z),(w*1.461,height*.73,.55),'Reef0',.211)
            for _ in range(2):shrub(x+(rng.random()-.5)*.76,height+.05,z-.27-rng.random()*.41,rng.uniform(.136,.324))
            home=c.frame(g,'Cottage%02d'%(j*9+i),(x,height,z),rng.uniform(-.39,.77))
            house(c,home,i,rng.choice(['Plaster','Plaster','Cream']),rng.choice(['SlateRoof','RedTile','Clay','Berry']),w,h,rng)
            if i%2==0:shrub(x+w*.637,height,z+.14,.141)
    for i in range(49):
        x=-2.146-i*.134;z=shore(x)+rng.random()*.26
        h=altitude(x,z)+rng.random()*.092
        rock(c,g,rng,(x,0,z),(rng.uniform(.215,.476),h,.337),rng.choice(reef),rng.random())
        if i%2==0:shrub(x,h*.86,z+.041,rng.uniform(.074,.163))
        for j in [1,2]:
            r=rng.uniform(.093,.208)/j**.48
            rock(c,g,rng,(x+.043*j,.012,z+.214*j),(r,r*rng.uniform(.51,1.18),r*.791),rng.choice(reef),rng.random(),7)
    for x,y,z,w,h,d,i in [(-9.77,.006,-7.37,.116,.087,.121,2),(-9.82,.067,-7.67,.217,.166,.181,3),
        (-9.66,.172,-7.875,.312,.318,.221,0),(-9.21,.016,-7.781,.238,.149,.15,2),(-9.25,.414,-8.17,.339,.291,.244,3)]:
        rock(c,g,rng,(x,y,z),(w,h,d),reef[i],x*.7)

def breakwater(c,g,rock,rng):
    c.box(g,'Quay','Reef0',(-1.453,.148,-9.6),(3.326,.52,.51),.012)
    c.box(g,'Sill','Cream',(-1.453,.432,-9.6),(3.368,.055,.52),.004)
    for i in range(38):
        rock(c,g,rng,(rng.uniform(-3.18,.17),.011,-9.292+.161*rng.random()),(.164,rng.uniform(.061,.213),.173),'Reef%d'%(i%4),i,7)
    for i in range(15):
        x=-3.01+i*.221
        c.box(g,'QuayFace','Reef%d'%(i%4),(x,.271,-9.319),(.216,.12,.076),.007)
        c.box(g,'QuayFace','Reef%d'%((i+3)%4),(x-.057,.159,-9.321),(.213,.089,.081),.007)
        c.box(g,'Capping','Plaster',(x,.401,-9.315),(.213,.044,.118),.005)
    for j in range(7):c.box(g,'Step','Reef2',(-1.746,.407-j*.054,-9.2+j*.091),(.352,.061,.113),.004)
    for j in range(8):
        x=-2.94+.368*j
        c.lathe(g,'Post','Night',(x,.53,-9.41),[(.018,-.092),(.012,.092)],8)
        if j%3==1:c.oval(g,'Lustre','PortLight',(x,.61,-9.41),(.024,.034,.024),8,4)
        if j<7:c.tube(g,'Chain','Night',[(x,.565,-9.41),(x+.19,.532,-9.41),(x+.37,.565,-9.41)],.006,4)
    light=c.frame(g,'RedTower',(.026,.45,-9.6))
    for name,mat,y,r1,r2,h in [('Beacon','Red',.24,.135,.091,.48),('Foot','Reef2',.021,.156,.14,.045),('Band','Night',.048,.141,.141,.015),
                 ('WhiteBand','Plaster',.326,.111,.106,.055),('Capital','Red',.437,.091,.137,.078),('Walk','Night',.487,.161,.161,.026),
                 ('Chamber','PortLight',.574,.071,.071,.14),('Cone','Red',.697,.143,.009,.117),('Roof','Night',.641,.145,.145,.015),('Pin','Night',.765,.008,.008,.112)]:
        c.lathe(light,name,mat,(0,y,0),[(r1,-h/2),(r2,h/2)],24)
    c.box(light,'Door','Night',(.009,.103,.12),(.057,.103,.024))
    for y in [.196,.38]:
        c.box(light,'Frame','Night',(-.031,y,.127-y*.074),(.029,.046,.026))
        c.box(light,'Window','PortLight',(-.031,y,.142-y*.074),(.014,.029,.007))
    for k in range(10):
        c.lathe(light,'Picket','Night',(.149*cos(k*pi/5),.538,.149*sin(k*pi/5)),[(.004,-.046),(.004,.046)],6)
    c.tube(light,'Rail','Night',ring_pts(.149,.582,23),.0046,6,True)
    for k in range(6):c.lathe(light,'Post','Night',(.094*cos(k*pi/3),.573,.094*sin(k*pi/3)),[(.009,-.075),(.008,.075)],7)
    c.oval(light,'Crown','Red',(0,.823,0),(.014,.014,.014),9,5)

def fishing(c,g):
    def hull(u,v,s):
        x=2*u-1
        return x*.36*(.72+.28*v),.107*v-.073+.028*x**4,s*.115*(1.002-x*x)*(.31+.69*sqrt(v))
    for s in [-1,1]:
        side=c.grid(g,'Hull','Plaster',20,7,lambda u,v:hull(u,v,s),flip=s<0)
        side.modifiers.new('Gunwale','SOLIDIFY').thickness=.0062
        c.tube(g,'BootTop','Red',section(lambda t:hull(t,.98,s),20),.012)
        c.tube(g,'Stay','Cream',[(s*.29,.061,0),(0,.64,0)],.004,5)
    c.grid(g,'Sole','Cream',19,3,lambda u,v:hull(u,.978,1-2*v))
    c.box(g,'Cabin','Cream',(.08,.104,0),(.17,.117,.106),.006)
    c.box(g,'Roof','Night',(.08,.173,0),(.198,.019,.132),.006)
    for k in [-1,1]:c.box(g,'CabinGlass','PortLight',(.08+k*.036,.12,.055),(.054,.035,.009))
    c.lathe(g,'Mast','Plaster',(0,0,0),[(.011,.03),(.007,.719)],9)
    c.tube(g,'Spar','Plaster',[(0,.229,0),(-.237,.207,0)],.009)
    c.tube(g,'Furled','Cream',[(0,.245,0),(-.073,.228,.012),(-.16,.226,.004),(-.234,.217,0)],.016,7)
    flag=c.grid(g,'Gaff','Red',8,2,lambda u,v:(.11*u,.721-.055*(1-u)*v-.019*u,.015*sin(6*u)),flip=True)
    flag.modifiers.new('Hem','SOLIDIFY').thickness=.002
    c.oval(g,'MastLight','PortLight',(0,.548,0),(.019,.022,.019),9,5)

def village(c,rock):
    c.collection('Fishermen')
    rng=Random(640)
    g=c.frame(None,'Harbor',(.25,-3.25,-10.25))
    g.scale=(4.18,4.18,3.63)
    for key,col in [('Reef0','424c64'),('Reef1','514d69'),('Reef2','61677d'),('Reef3','39495e'),('Grove','496c58'),('Palm','678049'),('BayLeaf','355e4e'),
                    ('RedTile','8a4648'),('Berry','703643'),('SlateRoof','6f5470'),('Clay','a95e45'),('Plaster','b7a299'),('Cream','c8b8ac'),('Red','cf3733'),
                    ('Night','2b3456'),('Haze0','6c7187'),('Haze1','545f71')]:
        flat(c,key,col,.71,0,1,('293650',.186))
    flat(c,'PortLight','ffda86',.31,0,1,('ffbc6a',1.027))
    bluffs(c,g)
    port(c,c.frame(g,'Port',(2.064,0,0)),rock,rng)
    breakwater(c,c.frame(g,'Breakwater',(.82,0,0)),rock,rng)
    for i,(x,z,s) in enumerate([(1.233,-7.41,.87),(3.17,-8.15,.64),(4.55,-9.1,.77)]):
        b=c.frame(g,'Boat%d'%i,(x,.046,z),-.49)
        b.scale=(s,s,s)
        fishing(c,b)
    for i in range(27):
        t=i/26;x=6.37+.41*sin(8*t)+.24*rng.random();z=-7.44+4.3*t
        rock(c,g,rng,(x,.01,z),(.42,.22+.19*rng.random(),.342),'Reef%d'%(i%4),i,8)
        rock(c,g,rng,(x-.34,-.016,z+.125),(.237,.077+.099*rng.random(),.204),'Reef0',.5*i,7)
        if i%4==0:rock(c,g,rng,(x,.193,z),(.177,.151,.167),'Grove',i,7)
