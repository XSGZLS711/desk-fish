"""塔室外立面。外墙、檐槽、灯室和外灯在一个可切换集合里。"""
from loft import ring_pts,polar,section,sin,cos,sqrt,tau,pi,radians
from dyes import flat

def lantern(c,g,pos):
    def cap(tag,m,r,low,h,top,n):
        def p(a,v):
            t=1.34*v
            return pos(a,top+(r-top)*(cos(t)-cos(1.34))/(1-cos(1.34)),low+h*sin(t)/sin(1.34))
        for i in range(n):
            l=tau*i/n
            sheet=c.grid(g,tag,m,4,12,lambda u,v:p(l+u*tau/n,v))
            sheet.modifiers.new('Sheet','SOLIDIFY').thickness=.011
            c.tube(g,'RollSeam','Flash',section(lambda v:p(l,v),16),r*.0057,6)
    cap('RoofPlate','Cap',3.062,2.262,.844,.726,30)
    for m,y,r,h,r0 in [('Ship',3.067,1.286,.13,.942),('White',3.131,1.379,.059,1.386),('Coral',3.229,.902,.167,.934),
                       ('Ship',3.323,.951,.078,.931),('Ship',4.338,.978,.081,.928),('Coral',4.408,1.067,.093,1.048)]:
        c.lathe(g,'Collar',m,(0,y,0),[(r0,-h/2),(r,h/2)],64)
    for i in range(24):
        a=tau*i/24
        c.tube(g,'WatchRail','Ship',[pos(a,1.342,3.145),pos(a,1.342,3.59)],.019)
        if i%2==0:
            c.tube(g,'Brace','Ship',[pos(a,1.258,3.028),pos(a,.847,2.89)],.041)
            c.tube(g,'Pier','Ship',[pos(a,.858,3.338),pos(a,.858,4.341)],.041,8)
            c.oval(g,'Finial','Brass',pos(a,1.342,3.594),(.029,.031,.029),9,5)
            c.arc(g,'LightPane','LampGlass',a,a+tau/12,.849,3.831,.951,.009,.0019,n=5)
    for y in [3.363,3.581]:c.tube(g,'Lookout','Ship',ring_pts(1.347,y,52),.019,7,True)
    for y in [3.469,4.219]:c.tube(g,'Gasket','Brass',ring_pts(.861,y,47),.032,7,True)
    c.lathe(g,'Pivot','Ship',(0,0,0),[(.084,3.339),(.081,4.337)],17)
    for i in range(-5,6):
        y=3.842+i*.069;r=.343+.039*cos(i*.498)
        c.lathe(g,'FresnelLens','Beacon',(0,y,0),[(r+.027,-.032),(r+.027,-.025),(r,.032)],36)
        c.tube(g,'FresnelEdge','Brass',ring_pts(r+.021,y-.031,34),.009,6,True)
    cap('Cap','Coral',1.066,4.43,.442,.111,18)
    c.lathe(g,'LightningRod','Ship',(0,0,0),[(.046,4.751),(.027,5.164)],15)
    c.oval(g,'Spire','Brass',(0,4.931,0),(.091,.081,.091),15)
    c.oval(g,'Tip','Gold',(0,5.163,0),(.039,.039,.039))
    shaft=c.frame(g,'Rotor',(0,3.838,0))
    flat(c,'Sweep','ffe398',.38,0,.017,('ffc84a',.12))
    for s in [-1,1]:
        c.grid(shaft,'Beam','Sweep',8,32,lambda u,v:((.18+u*1.09)*sin(v*tau),(.18+u*1.09)*cos(v*tau),s*(.44+14.53*u)),flip=s<0)

def threshold(c,g,a,pos):
    door=c.frame(g,'FrontDoor',pos(a,2.914,0),a)
    H=1.235
    for i in range(-5,6):
        x=i*.111;h=H+sqrt(.626**2-x*x)
        c.box(door,'DoorPlank','Marine',(x,h/2,.032),(.1095,h,.049),.005,axis=1)
    for s in [-1,1]:
        c.box(door,'Jamb','Walnut',(s*.637,H*.5,.022),(.133,H,.12),.013,axis=1)
        c.box(door,'Nosing','Brass',(s*.631,H*.5,.086),(.013,H,.014),.003,axis=1)
        for j in range(5):c.box(door,'Block','Coat',(s*.785,.125+.246*j,-.038),(.143,.241,.245),.016)
    for k in range(14):
        t=pi*(k+.5)/14
        c.box(door,'ArchStone','White',(.785*cos(t),H+.785*sin(t),-.037),(.152,.167,.241),.013).rotation_euler.y=-t
    for r,d,m,h in [(.626,.071,'Walnut',.048),(.607,.016,'Brass',.114),(.674,.026,'Honey',.096)]:
        c.tube(door,'CurvedPost',m,section(lambda t:(r*cos(t*pi),H+r*sin(t*pi),h),54),d,9)
    c.box(door,'Sill','Coat',(0,-.024,.059),(1.685,.084,.305),.013)
    c.box(door,'Kick','Brass',(0,.123,.061),(1.094,.128,.016),.004)
    c.box(door,'Plate','Brass',(-.474,.843,.084),(.074,.265,.057),.014)
    c.oval(door,'Latch','Brass',(-.477,.852,.149),(.049,.049,.049),14,7)
    h=c.frame(door,'Port',(0,1.343,.057))
    c.lathe(h,'Lantern','Cabin',(0,0,0),[(.189,.003),(.189,.039)],32,'z')
    c.tube(h,'Rim','Brass',ring_pts(.194,.043,32,True),.022,8,True)
    for s in [-1,1]:
        c.tube(h,'Bar','Ship',[(-.127,.127*s,.046),(.127,-.127*s,.046)],.013)
        t=a+s*.374
        light=c.frame(g,'PorchA' if s<0 else 'PorchB',pos(t,2.922,1.396),t)
        c.box(light,'Bracket','Ship',(0,.17,.094),(.061,.053,.221),.0052)
        c.lathe(light,'Sconce','Ship',(0,0,.19),[(.106,-.011),(.045,.052),(.023,.056),(.022,.172)],16)
        c.lathe(light,'Glass','Beacon',(0,0,.19),[(.072,-.169),(.074,-.003)],16)
        c.lathe(light,'Base','Ship',(0,0,.19),[(.049,-.217),(.106,-.166)],16)
        for j in range(6):c.tube(light,'Frame','Ship',[(.082*cos(j*pi/3),y,.19+.082*sin(j*pi/3)) for y in [0,-.17]],.008,5)

def lighthouse(c,pos):
    c.collection('ExteriorSet')
    g=c.frame(None,'Exterior')
    A=radians(c.ctx.layout['window']['angle'])
    a=radians(c.ctx.layout['door']['angle'])
    # 独立外壳没有穿过房间的实心圆柱。沿海窗两端的角度收口。
    c.arc(g,'Mortar','Coat',A,tau-A,2.899,1.075,2.166,.031,.004,n=119)
    count=27
    for j in range(11):
        y=.151+.175*(j+.5)
        shift=.39 if j%2==0 else 0
        edges=[A]+[A+(tau-2*A)*(i+shift)/count for i in range(1,count)]+[tau-A]
        for i,(p,q) in enumerate(zip(edges,edges[1:])):
            c.arc(g,'Stucco','White' if (j+i)%5 else 'Coat',p+.0007,q-.0007,2.915,y,.172,.047,.005,n=4)
    for y,w,r,m in [(.068,.125,2.964,'Ship'),(.144,.044,2.976,'Brass'),(2.097,.128,2.963,'Ship'),(2.18,.072,3.042,'White'),(2.254,.082,3.073,'Coral')]:
        c.arc(g,'Rim',m,0,tau,r-.072,y,w,.144,.006,n=96)
    cut=getattr(c.ctx,'porthole',False)
    if cut:
        from porthole import fitting
        fitting(c,g,True)
    for j,t in enumerate([-1.87,-1.05,-.281,1.604]):
        if j==3 and cut:continue
        p=c.frame(g,'Window',pos(t,2.927,1.192),t)
        p.scale=(1.12 if j%2==0 else .989,)*3
        for m,r,h,d in [('White',.309,0,.069),('Ship',.253,.04,.051),('Cabin',.212,.071,.018)]:
            c.lathe(p,'Ring',m,(0,0,0),[(r,h-d*.5),(r,h+d*.5)],32,'z')
        c.tube(p,'Rim','Brass',ring_pts(.21,.087,30,True),.019,7,True)
        for i in range(9):
            c.oval(p,'Bolt','Ship',(.275*cos(i*tau/9),.275*sin(i*tau/9),.039),(.012,.012,.008),8,4)
        c.box(p,'Cross','Ship',(0,0,.084),(.018,.43,.023),.002)
        c.box(p,'Cross','Ship',(0,0,.084),(.433,.019,.023),.002)
        c.box(p,'Ledge','White',(0,-.334,.024),(.726,.074,.146),.013)
    # 里外共用 bay_Sash 的四十八扇弯玻璃。外立面只做洞口的上下滴水和两侧返口。
    c.arc(g,'SeatBase','White',-A,A,2.845,.108,.219,.194,.004,n=68)
    for t in [-A,A]:
        jamb=c.face(g,'Return',t,2.846,1.142)
        c.box(jamb,'Jamb','Coat',(0,0,0),(.108,1.807,.171),.011,cut=2)
        c.box(jamb,'Facing','Ship',(0,0,-.094),(.125,1.789,.036),.006,cut=2)
        for y in [-.793,.793]:
            c.lathe(jamb,'Rivet','Brass',(0,y,-.115),[(.013,-.004),(.014,0),(.013,.004)],10,'z')
    for y,s in [(.216,1),(2.063,-1)]:
        c.arc(g,'Lip','White',-A-.022,A+.022,2.907,y,.086,.279,.008,n=65,cut=2)
        c.arc(g,'Drip','Brass',-A-.026,A+.026,3.035,y+.036*s,.023,.049,.003,n=65)
        c.arc(g,'Rebate','Ship',-A,A,2.816,y+.037*s,.027,.086,.004,n=65)
    threshold(c,g,a,pos)
    lantern(c,g,pos)
