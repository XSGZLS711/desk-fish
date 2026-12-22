"""塔门、旧灯、弧柜、信件、裁画、雪景球与按键星灯。机械运动的局部轴随原件保留。"""
from loft import polar,ring_pts,section,pairgrid,pi,tau,sin,cos,hypot,sqrt,radians
from dyes import flat,paint
from softgoods import print_color
from bay import pull

def stud(c,g,p,r=.006):
    x,h,z=p
    c.lathe(g,'Rivet','Brass',p,[(r,-.002),(r,0),(r*.59,.47*r)],9,'z')
    c.box(g,'Nick','Iron',(x,h,z+.484*r),(.96*r,.15*r,.12*r)).rotation_euler.y=.69*cos(10*x+h)

def threshold(c,a):
    c.collection('Entryway')
    g=c.face(None,'Door',pi+a,2.64)
    H=1.24
    # 每块立板按圆弧裁成独立榫板，厚门边与两侧立框相接。
    for i in range(-5,6):
        x=i*.116
        p=[]
        for k in range(5):
            q=x+(k/4-.5)*.1154
            y=H+sqrt(.665**2-q*q)
            for r,b in [(0,-.031),(y,-.031),(y,.031),(0,.031)]:p.append((q,r,b))
        fs=pairgrid(5,4,False,True)
        fs.extend([(0,1,2,3),(19,18,17,16)])
        c.mesh(g,'ShipBoard','Marine',p,fs,bevel=.0028,axis=1,flip=True,cut=2)
    def jamb(label,mat,r,d,z):
        pts=[(-r,0,z),(-r,H,z)]
        pts+=[(-r*cos(u*pi/48),H+r*sin(u*pi/48),z) for u in range(1,49)]
        pts.append((r,0,z))
        c.tube(g,label,mat,pts,d,12)
    for ro,m,d,z in [(.674,'Join',.053,-.009),(.661,'Walnut',.035,.024),(.637,'Honey',.011,.042),(.703,'Brass',.007,.042)]:
        jamb('Jamb',m,ro,d,z)
    for k in range(13):
        # 拱券保留每块楔形石的内轮廓和外径差，拱顶石凸起。
        a0=k*pi/13+.003;a1=(k+1)*pi/13-.003
        p=[]
        for a in (a0,a1):
            for r,z in [(.705,-.056),(.882,-.056),(.882,.075),(.705,.075)]:
                if k==6:z+=.017
                p.append((r*cos(a),H+r*sin(a),z))
        fs=pairgrid(2,4,False,True)+[(0,1,2,3),(7,6,5,4)]
        c.mesh(g,'Voussoir',['Shell','Sand','Blush'][k%3],p,fs,bevel=.012,cut=2)
    for s in [-1,1]:
        for k in range(5):c.box(g,'Footing',['Shell','Sand','Blush'][k%3],(.793*s,.124+.248*k,.021),(.175,.244,.119),.015,cut=2)
    eye=c.frame(g,'Spyglass',(0,1.327,.031))
    for m,r,z,d in [('Walnut',.235,0,.044),('Old',.219,.035,.016),('Brass',.207,.046,.018),('Marine',.156,.064,.008)]:
        c.lathe(eye,'Flange',m,(0,0,0),[(r-.004,z),(r,z+.003),(r,z+d-.003),(r-.004,z+d)],44,'z')
    for r in (.157,.206):c.tube(eye,'Seam','Gold',ring_pts(r,.065,48,True),.0058,7,True)
    for k in range(12):stud(c,eye,(.183*sin(k*tau/12),.183*cos(k*tau/12),.067),.011)
    for j in range(8):
        p=c.frame(eye,'Beam',(0,0,.076),roll=j*pi/4)
        c.mesh(p,'North','Gold',[(0,.12 if j%2==0 else .07,0),(-.014,.012,0),(.014,.012,0),(0,.055,.007)],[(0,1,3),(1,2,3),(2,0,3),(2,1,0)])
    c.oval(eye,'DoorGlass','Glass',(0,0,.078),(.153,.153,.025),28,18)
    c.oval(eye,'Dial','Brass',(0,0,.079),(.017,.017,.009))
    lock=c.frame(g,'Latch',(.493,.819,.032))
    c.box(lock,'Gasket','Old',(0,0,.011),(.078,.237,.021),.008,cut=2)
    c.box(lock,'Plate','Brass',(0,0,.024),(.069,.186,.013),.004,cut=2)
    for y in [-.103,.103]:stud(c,lock,(0,y,.024),.007)
    c.oval(lock,'Key','Join',(0,-.044,.032),(.011,.011,.003))
    c.box(lock,'KeyNeck','Join',(0,-.057,.031),(.009,.019,.003),.0008)
    c.lathe(lock,'Spindle','Brass',(0,.034,.03),[(.035,0),(.035,.011),(.024,.019),(.018,.041),(.021,.054),(.013,.069)],17,'z')
    c.tube(lock,'Lever','Brass',[(0,.034,.091),(-.013,.036,.108),(-.04,.037,.119),(-.159,.037,.119)],.0156,10)
    c.lathe(lock,'Handle','Walnut',(0,.037,.119),[(.019,-.154),(.022,-.146),(.024,-.1),(.02,-.055)],16,'x')
    for x in [-.156,-.055]:c.lathe(lock,'Pommel','Gold',(x,.037,.119),[(.023,-.004),(.023,.004)],16,'x')
    c.box(g,'Kick','Old',(0,.103,.038),(1.22,.171,.021),.009,cut=2)
    c.box(g,'Heel','Brass',(0,.103,.05),(1.185,.15,.008),.003,cut=2)
    for y in [.046,.159]:
        for j in range(-5,6):stud(c,g,(.111*j,y,.056))
    for y in [.358,1.235]:
        h=c.frame(g,'Hinge',(-.603,y,.036))
        c.box(h,'Leaf','Old',(.109,0,.009),(.234,.046,.018),.007)
        c.oval(h,'Tongue','Brass',(.224,0,.013),(.029,.029,.009),14,7)
        for x in [.053,.135,.212]:stud(c,h,(x,0,.021))
        for i in [-1,0,1]:c.lathe(h,'Knuckle','Brass' if i else 'Old',(0,i*.058,.023),[(.016,-.028),(.02,-.025),(.02,.025),(.016,.028)],13)
        c.lathe(h,'HingePin','Gold',(0,0,.023),[(.021,-.092),(.021,-.085),(.009,-.084),(.009,.084),(.021,.085),(.021,.092)],12)

def fixtures(c):
    c.collection('PortLights')
    flat(c,'Canvas','e1bf87',.82)
    flat(c,'Wick','fdd489',.241,.0,1,('ffbc60',3.1))
    flat(c,'Chimney','f4ce94',.19,.084,.234)
    g=c.face(None,'Rack',pi+.076,2.663,1.1)
    c.box(g,'Plaque','Oak',(0,.19,0),(.647,.087,.054),.011,cut=2)
    for y in [.164,.217]:c.box(g,'Line','Honey',(0,y,.026),(.625,.012,.012),.003,cut=2)
    for x in [-.261,-.04,.19]:
        c.lathe(g,'Rose','Old',(x,.197,.026),[(.026,0),(.025,.005),(.017,.011)],13,'z')
        c.tube(g,'Peg','Brass',[(x,.197,.033),(x,.197,.091),(x,.201,.108),(x,.216,.115),(x,.225,.115)],.0092,8)
        c.oval(g,'PegCap','Gold',(x,.225,.115),(.014,.014,.014))
    flag=c.frame(g,'Ensign',(.078,.109,.076))
    c.tube(flag,'Halyard','Canvas',[(-.142,0,0),(-.122,.087,.018),(.109,.091,.015),(.134,0,0)],.004)
    c.lathe(flag,'Spar','Honey',(0,0,0),[(.009,-.178),(.009,.178)],12,'x')
    for s in [-1,1]:c.oval(flag,'SparTip','Brass',(.175*s,0,0),(.012,.012,.012))
    def shape(u,v):return (u-.5)*.273,-(.244+.105*(1-abs(u*2-1)))*(1-v),.011*sin(4*pi*u+.51*v)-.012*(1-v)
    ob=c.grid(flag,'Pennant','Marine',28,16,shape)
    ob.modifiers.new('Back','SOLIDIFY').thickness=.003
    c.tube(flag,'Hem','Canvas',[shape(0,1),*section(lambda t:shape(t,0),28),shape(1,1)],.0031)
    for m,r in [('Brass',.048),('Gold',.032)]:
        c.tube(flag,'Compass',m,[(r*cos(i*tau/30),r*sin(i*tau/30)-.146,.017) for i in range(30)],.0033,5,True)
    c.tube(flag,'Needle','Canvas',[(-.016,-.211,.018),(.016,-.081,.018)],.004,6)
    lamp=c.frame(g,'Lantern',(-.261,.035,.084))
    c.lathe(lamp,'OilTank','Old',(0,0,0),[(.066,-.109),(.079,-.104),(.091,-.096),(.091,-.087),(.079,-.082),(.074,-.069),(.061,-.064)],28)
    c.lathe(lamp,'LampHat','Brass',(0,0,0),[(.092,.033),(.095,.038),(.089,.044),(.068,.052),(.054,.069),(.038,.076),(.032,.081),(.031,.092)],28)
    c.lathe(lamp,'Chimney','Chimney',(0,0,0),[(.048,-.067),(.056,-.058),(.06,-.032),(.057,.003),(.048,.031),(.046,.047)],26)
    c.lathe(lamp,'Burner','Brass',(0,0,0),[(.041,-.069),(.041,-.061),(.027,-.054),(.019,-.037)],19)
    c.oval(lamp,'Light','Wick',(0,-.009,0),(.022,.042,.022),15)
    for y,r in [(.038,.094),(.074,.042),(-.066,.071),(-.103,.081)]:
        c.tube(lamp,'Lip','Gold',ring_pts(r,y,25),.0033,6,True)
    for j in range(6):
        t=tau*j/6
        c.tube(lamp,'Brace','Old',[polar(t,d,y) for d,y in [(.068,-.081),(.07,-.027),(.066,.017),(.078,.049)]],.003)
        c.oval(lamp,'Keeper','Brass',polar(t,.081,-.071),(.005,.005,.005),8,5)
    c.tube(lamp,'Bail','Old',section(lambda t:(.081*cos(t*pi),.048+.111*sin(t*pi),0),24),.0054,7)
    c.lathe(lamp,'BailGrip','Walnut',(0,.158,0),[(.0087,-.039),(.011,-.017),(.011,.017),(.0087,.039)],12,'x')

def locker(c,g,a,b,r,R,H):
    d=R-r
    c.arc(g,'Crown','Honey',a,b,(r+R)/2,H-.021,.042,d+.028,.009,n=30,cut=3)
    c.arc(g,'Base','Oak',a,b,(r+R)/2,.035,.066,d+.004,.005,n=26,cut=2)
    c.arc(g,'Back','Walnut',a,b,R-.017,.269,.413,.024,.003)
    c.arc(g,'Shelf','Oak',a+(b-a)/4,a+3*(b-a)/4,(r+R)/2,.27,.017,d-.051,.003)
    for y in [.066,H-.051]:
        c.arc(g,'EndRail','Walnut',a,b,r-.005,y,.021,.034,.004,cut=2)
        c.arc(g,'Stringing','Honey',a,b,r-.018,y,.005,.012,.0012)
    for i in range(5):
        t=a+(b-a)*i/4
        post=c.face(g,'Partition',t,r)
        c.box(post,'Divider','Walnut',(0,.268,-d*.5),(.022,.42,d-.028),.0031,axis=1)
        c.box(post,'Post','Oak',(0,.267,-.011),(.027,.417,.049),.004,cut=2,axis=1)
        for y in [.085,.454]:stud(c,post,(0,y,.014),.0047)
    for i in range(4):
        l=a+(b-a)*i/4;u=l+(b-a)/4
        for j in range(2 if i in [0,3] else 1):
            pair=i in [0,3]
            high=.187 if pair else .381
            y=.072+(.195 if pair else .389)*(j+.5)
            box=c.frame(g,'Drawer' if pair else 'DoorLeaf')
            front=c.face(box,'Front',(l+u)/2,r-.024,y)
            c.arc(box,'Panel','Oak',l+.007,u-.007,r+.009,y,high,.041,.005,grain='rim' if pair else 'upright')
            c.arc(box,'Cove','Walnut',l+.012,u-.012,r-.011,y,high-.021,.012,.005)
            c.arc(box,'Inset','Honey',l+.016,u-.016,r-.015,y,high-.049,.01,.004,grain='rim' if pair else 'upright')
            for side in [-1,1]:
                c.arc(box,'Rail','Oak',l+.014,u-.014,r-.019,y+side*(high*.5-.019),.014,.014,.0026)
                p=c.face(box,'Muntin',l+.015 if side<0 else u-.015,r-.019,y)
                c.box(p,'Upright','Oak',(0,0,0),(.014,high-.04,.014),.0025,axis=1)
            if pair:
                c.box(front,'Base','Oak',(0,-.079,-.202),(.298,.014,.279),.002)
                c.box(front,'DrawerBack','Oak',(0,0,-.342),(.298,.159,.017),.002)
                for k in [-1,1]:c.box(front,'Slide','Honey',(.144*k,0,-.194),(.012,.159,.284),.002,axis=2)
                mount=c.frame(front,'Mount',(0,-.103,-.024))
                mount.scale=(1.28,)*3
                pull(c,mount)
                c.box(front,'Stamp','Old',(0,.052,.002),(.073,.026,.008),.002)
                c.box(front,'Label','Canvas',(0,.052,.006),(.063,.015,.001))
                for x in [-.014,.008]:c.box(front,'Ink','Walnut',(x,.052,.0067),(.016,.0013,.0006))
            else:
                x=-.119 if i==1 else .119
                c.lathe(front,'Knob','Brass',(x,0,0),[(.026,-.003),(.026,.009),(.011,.012),(.011,.019),(.021,.024),(.021,.031),(.015,.04)],18,'z')
                for k in [-1,1]:
                    h=c.frame(front,'CupHinge',(-1.254*x,k*.129,0))
                    c.box(h,'Mount','Old',(0,0,.002),(.044,.035,.01),.004)
                    c.lathe(h,'BronzePin','Brass',(0,0,.007),[(.0076,-.034),(.0076,.034)],9)
                    for off in [-.019,.019]:stud(c,h,(off,0,.009),.0035)


def star(c,g):
    def points(r):
        # 五角折弯黄铜壳，用圆角毗连凹谷和星尖。
        hull=[(r*sin(pi*j/5)*(1 if j%2==0 else .529),r*cos(pi*j/5)*(1 if j%2==0 else .529)) for j in range(10)]
        path=[]
        for j,(x,y) in enumerate(hull):
            left=hull[(j-1)%10];right=hull[(j+1)%10]
            for t in [0,.33,.67,1]:
                l=(1-t)**2*.139;v=t*t*.139
                path.append((x*(1-l-v)+left[0]*l+right[0]*v,y*(1-l-v)+left[1]*l+right[1]*v))
        return path
    def shell(name,mat,r,z,d):
        face=points(r)
        pos=[(x,y,h) for h in [z-d*.5,z+d*.5] for x,y in face]
        n=len(face)
        fs=pairgrid(2,n,False,True)+[tuple(range(n)),tuple(reversed(range(n,n*2)))]
        c.mesh(g,name,mat,pos,fs,bevel=.0026,cut=2)
    shell('FoldedCase','Brass',.172,0,.091)
    shell('Amber','Amber',.158,.047,.013)
    shell('Porcelain','WhiteLight',.133,.056,.012)
    for z,d in [(-.031,.0021),(.03,.0024),(.044,.0035)]:
        c.tube(g,'Chase','Old' if z<.04 else 'Gold',[(x,y,z) for x,y in points(.172)],d,6,True)
    for j in range(5):
        t=tau*j/5
        stud(c,g,(.143*sin(t),.143*cos(t),.055),.0033)

def objects(c,cabinet,a,b,H):
    c.collection('LampsAndCabinet')
    flat(c,'Amber','ed993a',.37,0,1,('ff9751',1.36))
    flat(c,'WhiteLight','ffedc1',.45,0,1,('ffe5a3',2.72))
    flat(c,'Foam','f6e5c1',.55);flat(c,'Sea','4e7396',.31)
    flat(c,'Roof','ae3f31',.59);flat(c,'Leaf','57764f',.69);flat(c,'Pine','364e3a',.78)
    flat(c,'Slate','374456',.5);flat(c,'OrbitGlass','d3e5f7',.118,.12,.168)
    lamp=c.frame(cabinet,'StarLight',polar(b-.086,2.541,H),b-.086+.162)
    c.lathe(lamp,'Pedestal','Brass',(0,0,0),[(.103,.001),(.111,.006),(.109,.014),(.092,.027),(.074,.048),(.071,.052),(.028,.052),(.021,.084)],32)
    for r,y in [(.105,.007),(.094,.026),(.075,.046),(.024,.069)]:c.tube(lamp,'Cove','Old',ring_pts(r,y,32),.0026,7,True)
    star(c,c.frame(lamp,'LanternStar',(0,.198,0),.569))
    ctrl=c.frame(lamp,'PressRing',(.0295,0,.136))
    c.lathe(ctrl,'Base','Old',(0,0,0),[(.048,0),(.051,.003),(.045,.028),(.046,.031),(.041,.041)],24)
    c.tube(ctrl,'Collar','Brass',ring_pts(.047,.028,28),.003,7,True)
    cap=c.frame(ctrl,'PressCap')
    c.lathe(cap,'Key','Brass',(0,0,0),[(.032,.03),(.032,.055)],28)
    c.oval(cap,'FingerSurface','Gold',(0,.054,0),(.034,.0085,.034),32,14)
    c.tube(cap,'Contact','Old',ring_pts(.031,.055,30),.0018,6,True)
    snow=c.face(cabinet,'Orb',b-.221,2.504,H)
    c.lathe(snow,'Plinth','Walnut',(0,0,0),[(.087,0),(.093,.007),(.092,.021),(.081,.028),(.085,.049),(.078,.058)],31)
    for r,y in [(.091,.01),(.082,.032),(.081,.049)]:c.tube(snow,'Wire','Brass',ring_pts(r,y,31),.0031,6,True)
    dome=c.oval(snow,'BlownGlass','OrbitGlass',(0,.132,0),(.104,.104,.104),40,26)
    dome.modifiers.new('BlownWall','SOLIDIFY').thickness=.0011
    world=c.frame(snow,'OrbWorld',(0,.132,0))
    c.oval(world,'Wave','Sea',(0,-.05,0),(.081,.024,.081),20,10)
    for j in range(8):
        q=pi*j/4
        c.oval(world,'Hill','Leaf' if j%2 else 'Pine',(.041*cos(q),-.033,.036*sin(q)),(.023,.021+.003*cos(3*j),.024),9,5)
    c.oval(world,'Snow','Foam',(.008,-.021,0),(.04,.014,.037),14)
    for name,tint,y,r,top,h in [('Tower','Foam',-.012,.019,.013,.057),('Stripe','Roof',.014,.0178,.0165,.012),('Cap','Slate',.041,.021,.021,.006),
                                      ('Lighthouse','Wick',.047,.012,.012,.016),('Eaves','Roof',.063,.021,.0018,.013)]:
        c.lathe(world,name,tint,(.008,y,0),[(r,0),(top,h)],16)
    for j in range(5):
        t=tau*j/5
        c.lathe(world,'LightPost', 'Old',(.008+.012*cos(t),.047,.012*sin(t)),[(.0012,0),(.0012,.016)],6)

def correspondence(c,cabinet,a,H):
    c.collection('Correspondence')
    for j in range(3):paint(flat(c,'Art%d'%j,'ffecd9'),print_color(c.zone+'_Post%d'%j,j))
    def postcard(g,i,w,h):
        c.box(g,'Backing','Canvas',(0,0,-.002),(w+.007,h+.007,.0036),.0015,cut=2)
        c.grid(g,'Illustration','Art%d'%i,4,4,lambda u,v:((u-.5)*w,(v-.5)*h,.0009+.0004*sin(pi*u)*sin(v*pi)))
    for j in range(3):
        y=1.04 if j==2 else .936+.053*j
        mount=c.face(cabinet,'Card%d'%j,a+.167+.127*j,2.658,y)
        pin=.17 if j==2 else .102
        c.lathe(mount,'PictureRod','Brass',(0,pin,0),[(.007,-.094),(.005,.018)],9,'z')
        c.box(mount,'Clip','Brass',(0,pin,.014),(.025,.048,.022),.004,cut=2)
        c.lathe(mount,'Hinge','Old',(0,pin,.024),[(.006,-.015),(.006,.015)],10,'x')
        c.oval(mount,'Screw','Gold',(0,pin+.006,.031),(.005,.005,.004),9,5)
        postcard(c.frame(mount,'Print',roll=(j-1)*.129),[2,1,0][j],.404 if j==2 else .233,.349 if j==2 else .207)
    mail=c.face(cabinet,'Postbox',a+.161,2.553,H)
    c.box(mail,'Tray','Oak',(0,.008,0),(.29,.015,.119),.005,cut=2)
    for s in [-1,1]:
        c.box(mail,'Crate','Honey',(0,.044,s*.054),(.293,.065,.011),.003)
        c.box(mail,'Side','Oak',(s*.14,.044,0),(.012,.065,.10),.003)
        stud(c,mail,(.042*s,.043,.064),.003)
    c.box(mail,'Tag','Brass',(0,.043,.06),(.101,.033,.007),.003)
    postcard(c.frame(mail,'Letter',(.046,.11,.012),tilt=-.276,roll=-.146),1,.153,.108)
    letter=c.frame(mail,'Envelope',(-.047,.101,.031),roll=.08)
    c.box(letter,'Fold','Foam',(0,0,0),(.145,.105,.004),.001)
    c.mesh(letter,'Flap','Canvas',[(-.071,.051,.0022),(0,-.009,.0024),(.071,.051,.0022)],[(0,1,2)])
    c.lathe(letter,'Seal','Roof',(0,0,.003),[(.013,0),(.014,.004),(.011,.006)],13,'z')
    flowerpot(c,c.frame(mail,'Planter',(-.207,.001,-.038)))

def flowerpot(c,g):
    flat(c,'Soil','4d3525',.964);flat(c,'Enamel','366183',.319)
    c.lathe(g,'Pot','Enamel',(0,0,0),[(.038,0),(.038,.006),(.047,.009),(.058,.056),(.055,.072),(.052,.077),(.057,.078),(.057,.084),(.052,.087),(.047,.087)],30)
    for y,r in [(.015,.049),(.02,.05),(.073,.055),(.084,.057)]:
        c.tube(g,'Ring','Canvas',ring_pts(r,y,28),.0014,5,True)
    c.oval(g,'Soil','Soil',(0,.086,0),(.048,.006,.048),21)
    for j in range(12):
        theta=2.39996*j
        sprig=c.frame(g,'Sprig',(0,.088,0),theta)
        reach=.049+.021*cos(j)
        rise=.061+.059*sin(.433*j)
        c.tube(sprig,'Stem','Pine',[(0,0,0),(reach*.18,rise*.72,0),(reach*.63,.052+rise*.88,0)],.00186,6)
        def leaf(u,v):
            q=2*u-1
            w=.023*sin(pi*v)**.69+.003*sin(tau*v)
            return (reach*.63+.066*v,.052+rise*.88+.027*sin(pi*v)+.007*abs(q)-.024*v*v,q*w+.011*v*v)
        l=c.grid(sprig,'Blade','Leaf' if j%3 else 'Pine',6,9,leaf)
        l.modifiers.new('LeafBack','SOLIDIFY').thickness=.00052
        c.tube(sprig,'Vein','Leaf',section(lambda v:leaf(.5,v),8),.00091,4)

def cabinet(c,layout):
    a=pi+radians(layout['start']);b=pi+radians(layout['end']);h=layout['y']
    c.collection('Millwork')
    body=c.frame(None,'Cabinet')
    locker(c,body,a,b,layout['inner'],layout['outer'],h)
    objects(c,body,a,b,h)
    correspondence(c,body,a,h)

