"""雨窗湾。拆开弧骨、嵌玻、窄木槽、压线、铜拉销、窗下屉架及窗座软装。"""
from loft import Mold,polar,section,ring_pts,radians,cos,sin,tau,pi,gauss,pairgrid
from dyes import wood,brass,loom,flat
from softgoods import furniture,picture_book

def escutcheon(c,p,s):
    g=c.frame(p,'FrenchBolt',(0,.737,.038))
    c.box(g,'CastBack','Old',(0,0,0),(.033,.097,.004),.0019,cut=2)
    c.box(g,'StampedInset','Brass',(0,0,.0019),(.027,.083,.0022),.001,cut=2)
    for k in (-1,1):
        c.lathe(g,'Screw','Gold',(0,.034*k,.003),[(.0047,0),(.0047,.0009),(.0031,.0026)],10,axis='z')
        c.box(g,'Cut','Iron',(0,.034*k,.0056),(.0058,.00089,.00034)).rotation_euler.y=.63*k
    c.lathe(g,'PiercedBack','Old',(0,0,.003),[(.015,0),(.015,.002),(.011,.004),(.011,.008)],18,axis='z')
    c.lathe(g,'Bushing','Gold',(0,0,.011),[(.013,0),(.013,.002),(.012,.004),(.009,.006)],16,axis='z')
    c.tube(g,'Crank','Brass',section(lambda t:(s*(.084*t),.013*(1-cos(t*pi)),.016+.011*sin(t*2)-.006*cos(4*t)),16),
           lambda t:.0041+.0031*t**4+.0031*(1-t)**6,10)
    c.oval(g,'Grip','Old',(.084*s,.026,.031),(.016,.009,.0087),16)
    c.oval(g,'HandleRub','Gold',(.086*s,.028,.037),(.012,.0045,.002),14)

def window(c,A):
    c.collection('Frames')
    g=c.frame(None,'Sash')
    glass=c.frame(g,'Glazing')
    step=A/8
    for s in (-1,1):
        p=c.face(g,'Jamb',A*s,2.712)
        c.box(p,'Heartwood','Oak',(0,1.113,0),(.124,1.885,.154),.013,cut=3,axis=1)
        c.box(p,'Facing','Honey',(0,1.109,.081),(.069,1.866,.012),.005,cut=2,axis=1)
        for k in (-1,1):
            c.box(p,'RoundedBead','Walnut',(.045*k,1.115,.073),(.014,1.87,.013),.0052,cut=2,axis=1)
        for y in [.291,1.952]:
            c.box(p,'ClampingIron','Old',(0,y,0),(.131,.097,.179),.0045,cut=2)
            for v in (-1,1):
                c.box(p,'Cuff','Brass',(0,y+.037*v,0),(.135,.009,.182),.0027,cut=2)
        for i in range(9):
            c.lathe(p,'JambStud','Brass',(0,.357+i*.188,.085),[(.012,0),(.012,.003),(.007,.008),(.004,.009)],10,'z')
    for y,s in ((.257,1),(2.024,-1)):
        c.arc(g,'HeadSill','Oak',-A,A,2.717,y,.035,.143,.005,cut=2)
        c.arc(g,'Reveal','Walnut',-A,A,2.738,y+.016*s,.019,.064,.003,cut=2)
        c.arc(g,'EdgeFlash','Brass',-A,A,2.7,y+.016*s,.0052,.016,.002)
    c.arc(g,'Apron','Walnut',-A,A,2.713,.201,.089,.152,.008,cut=2)
    for i in range(1,16):
        a=-A+i*step
        p=c.face(g,'Mullion',a,2.749)
        thick=i%2==0
        w=.0248 if thick else .0124
        c.box(p,'Stile','Walnut' if thick else 'Marine',(0,1.145,0),(w,1.758,.041 if thick else .035),.0018,cut=2,axis=1)
        if thick:
            c.box(p,'Ovolo','Oak',(0,1.143,.027),(.018,1.744,.015),.004,cut=2,axis=1)
            for t in (-1,1):
                c.box(p,'Fillet','Old',(t*.0125,1.145,.013),(.0036,1.74,.0085),.0013,axis=1)
            for y in (.299,1.981):
                c.box(p,'Iron','Old',(0,y,.005),(.035,.075,.061),.004)
                c.box(p,'Band','Brass',(0,y,.006),(.038,.008,.065),.002)
                for h in (-.02,.02):
                    c.oval(p,'Button','Gold',(0,y+h,.036),(.0048,.0048,.003),8,5)
        else:c.box(p,'BronzeRidge','Old',(0,1.146,.0185),(.003,1.742,.003),.001)
        if i in [4,12]:escutcheon(c,p,1 if i==4 else -1)
    rows=(.272,.737,1.532,2.016)
    for i in range(16):
        a=-A+i*step;b=a+step
        # 直棂的榫肩位置在每块玻璃的边界，格档的木榫只进入框内，不穿过玻璃。
        left=.0124 if i%2==0 else .0062
        right=.0186-left
        if i==0:left=.062
        if i==15:right=.062
        l=a+left/2.749;r=b-right/2.749
        for j in range(3):
            lo=rows[j]+(.001 if not j else .007)
            hi=rows[j+1]-(.001 if j==2 else .007)
            pane=c.arc(glass,'Pane%02d%d'%(i,j),'Glass',l+.00031,r-.00031,2.764,(hi+lo)/2,hi-lo-.0014,.005,.00067,n=5)
            pane['thickness_mm']=5.0
            for t,v in [(l,1),(r,-1)]:
                groove=c.face(g,'Rabbet',t+.00084*v,2.753,(hi+lo)/2)
                c.box(groove,'Putty','Seal',(0,0,-.004),(.0049,hi-lo,.008),.00087,axis=1)
                c.box(groove,'Beading','Walnut',(0,0,.003),(.0054,hi-lo,.007),.0011,axis=1)
        for h in rows[1:3]:
            c.arc(g,'Rail','Walnut',l,r,2.75,h,.014,.042,.0013,n=4)
            c.arc(g,'Tongue','Oak',l-.001,r+.001,2.754,h,.009,.023,0,n=4)
            c.arc(g,'RailLip','Old',l,r,2.728,h-.002,.003,.004,.0008,n=3)
            for y in [-.0073,.0073]:
                c.arc(g,'GlazingCord','Seal',l,r,2.757,h+y,.0024,.008,0,n=3)
    # 同一张按角度展开的透明曲面交给实时雨滴着色器，Blender 中可独立选择。
    damp=flat(c,'RainFilm','bdccdf',.18,.08,.022)
    c.grid(g,'RainPane',damp,64,3,lambda u,v:polar((1-2*u)*A,2.775,.20+1.95*v))

def pull(c,p):
    pill=c.frame(p,'BinPull',(0,.074,.0145))
    c.box(pill,'Foot','Old',(0,.002,0),(.084,.025,.004),.0018)
    # 锤出内外壳，开口朝下，外唇压卷。铜罩背面可从下方看到。
    profile=[(0,1),(.21,1),(.5,1),(.84,1),(1.21,1),(1.57,1),(1.57,.897),(1.21,.897),(.84,.897),(.5,.897),(.21,.897),(0,.897)]
    pos=[]
    for i in range(17):
        u=.025+(pi-.05)*i/16
        for v,s in profile:
            pos.append((-.035*cos(u),-.009+.028*sin(u)*sin(v)*s,.0025+.024*sin(u)*cos(v)*s))
    fs=pairgrid(17,len(profile),False,True)
    fs.extend([tuple(range(12)),tuple(reversed(range(192,204)))])
    c.mesh(pill,'Hood','Brass',pos,fs,smooth=True)
    c.tube(pill,'CurledRim','Gold',section(lambda u:(-.035*cos(pi*u),-.009,.002+.024*sin(pi*u)),20),.002,6)
    for s in [-1,1]:
        c.lathe(pill,'Flange','Old',(.039*s,0,.001),[(.009,0),(.009,.0015),(.005,.002)],10,'z')
        c.oval(pill,'RoundHead','Gold',(.039*s,0,.003),(.004,.004,.002),10,4)
        c.box(pill,'Slot','Iron',(.039*s,0,.005),(.004,.0006,.0004)).rotation_euler.y=.6*s

def case(c,A,r):
    c.collection('Joinery')
    seat=c.frame(None,'Seat')
    shell=c.frame(seat,'Chest')
    c.arc(shell,'Floor','Walnut',-A,A,2.14,.019,.031,1.02,.003)
    c.arc(shell,'Deck','Oak',-A,A,2.14,.12,.023,1.04,.003)
    c.arc(shell,'Back','Walnut',-A,A,2.642,.071,.109,.029,.003)
    for name,mat,d,y,w,h in [('Toe','Join',.023,.012,.022,.027),('Skirt','Walnut',.015,.026,.023,.059),
                              ('Rub','Honey',-.009,.036,.005,.011),('Nosing','Oak',.008,.118,.028,.064),
                              ('Chase','Brass',-.022,.118,.004,.011)]:
        c.arc(shell,name,mat,-A,A,r+d,y,w,h,.0015,n=64,cut=2)
    for j in range(9):
        a=-A+j*A/4
        rail=c.face(shell,'Upright',a,r)
        c.box(rail,'Jamb','Walnut',(0,.07,-.013),(.017,.074,.049),.002,axis=1)
        c.box(rail,'Runner','Walnut',(0,.07,-.517),(.015,.075,.971),.002,axis=2)
        for h in [.048,.093]:
            c.oval(rail,'Peg','Honey',(0,h,.012),(.0025,.0025,.0019),8,4)
    for j in range(8):
        a=-A+j*A/4;b=a+A/4;q=(a+b)/2
        draw=c.frame(shell,'Drawer%02d'%j)
        # 抽箱两侧平行，内侧加窄轨，正面保持圆柜弧线。
        p=c.face(draw,'Slider',q,r)
        w=.231
        c.box(p,'Bottom','Honey',(0,.042,-.323),(w,.009,.583),.0012)
        c.box(p,'Rear','Oak',(0,.073,-.61),(w,.062,.011),.001)
        for side in [-1,1]:
            c.box(p,'Cheek','Honey',(side*(w-.011)/2,.073,-.321),(.011,.062,.569),.0016,axis=2)
            c.box(p,'Rail','Old',(side*(w+.004)/2,.061,-.313),(.004,.013,.552),.0014,axis=2)
        c.arc(draw,'DrawerFace','Oak',a+.006,b-.006,r+.011,.071,.066,.032,.002,n=7,grain='upright')
        c.arc(draw,'RaisedPanel','Honey',a+.013,b-.013,r-.004,.071,.043,.009,.002,n=6,grain='upright')
        for y in [.045,.098]:
            c.arc(draw,'Shoulder','Walnut',a+.007,b-.007,r-.008,y,.011,.012,.0016,n=6)
        for s in [-1,1]:
            stile=c.face(draw,'Bead',q+s*(A/8-.011),r)
            c.box(stile,'Upright','Walnut',(0,.071,.009),(.013,.046,.011),.001,axis=1)
            for h in [.045,.098]:
                c.oval(stile,'Nail','Brass',(0,h,.014),(.0031,.0031,.0025),8,4)
            for j in [.019,.063]:
                tag=c.face(shell,'Tack',q+s*j,r-.024,.118)
                c.oval(tag,'Stud','Brass',(0,0,.002),(.005,.005,.0038),10,5)
        pull(c,p)
    return seat

def build(ctx):
    c=Mold(ctx)
    wood(c);brass(c);loom(c)
    A=radians(ctx.layout['window']['angle'])
    r=ctx.layout['window']['inner']
    window(c,A)
    seat=case(c,A,r)
    furniture(c,seat,A,r)
    picture_book(c,ctx.layout['contact']['book'])

