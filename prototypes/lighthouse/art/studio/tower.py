"""主屋。每片屋顶和座墙有独立方向、厚度和剖切界线。木地板从带宽裁成整圆。"""
from loft import Mold,polar,section,ring_pts,radians,sin,cos,pi,tau,sqrt,hypot,gauss,pairgrid
from dyes import flat,wood,brass,paint,linear,rgb,image,ridge
from cabinet import threshold,fixtures,cabinet
from random import Random
import numpy as np

def stone(c):
    # 石灰石中不同比例的云母和小贝壳夹杂共用深度图。孔眼仅改变石材自身法线。
    n=256
    rng=np.random.default_rng(185)
    v,u=np.indices((n,n))/n
    base=np.zeros_like(u)
    for f in (4,8,16,32,64,128):
        pat=rng.normal(0,1,(f,f))
        x=(u*f).astype(int);y=(v*f).astype(int)
        a=u*f-x;b=v*f-y
        a=a*a*(3-2*a);b=b*b*(3-2*b)
        lerp=(pat[y,x]*(1-a)+pat[y,(x+1)%f]*a)*(1-b)+(pat[(y+1)%f,x]*(1-a)+pat[(y+1)%f,(x+1)%f]*a)*b
        base+=lerp*f**-.32
    grain=rng.normal(0,1,u.shape)
    pits=np.maximum(0,grain-1.69)
    shape=.174*base-.082*pits+.034*grain
    nm=ridge(c.zone+'_Shell',shape,.856-.055*grain,.01,1.52)
    fl=np.clip(1+base*.102+.037*grain-.21*pits,.29,1.54)
    for name,hue in [('Sand','c4a98b'),('Shell','d9b99c'),('Blush','cfad8b'),('Lime','b39c87')]:
        paint(flat(c,name,hue),image(c.zone+'_'+name+'Rock',fl[:,:,None]*rgb(hue)),nm,(.653,.57))

def mill(c):
    # 长条板取自一张超过 2 米的木料样板。年轮密度随离髓距离改变，疤眼疏落分层，
    # 再按每块板的长度随机错位、翻面。每根板沿长边最多读一次完整纹理。
    n=512
    z,x=(np.indices((n,n*2))+.5)/np.array([n,n*2])[:,None,None]
    rng=np.random.default_rng(802)
    v=z+.017*np.sin(tau*(x+2*z))+.004*np.sin(tau*(6*x+3*z))+.002*np.cos(tau*(3*x-17*z))
    eye=np.zeros_like(z)
    for px,pz,r in [(.164,.669,.79),(.672,.322,.96),(.462,.874,.423),(.826,.135,.33)]:
        a=(x-px)/(.038*r)
        b=(v-pz)/(.026*r)
        d=np.sqrt(a*a+b*b)
        v+=.014*r*b*np.exp(-d*d*.29)
        eye+=np.exp(-d**2*2.83)*.54+.154*np.exp(-d**2*.56)*np.sin(d*15)
    distance=101*v+1.66*np.sin(tau*4*v)+.694*np.cos(tau*(11*v+x))+.118*np.sin(tau*(31*v+x*2))
    annual=(.5+.5*np.cos(tau*distance))**5
    pores=np.repeat(rng.standard_normal((n,n//4)),8,axis=1)
    grain=rng.standard_normal(v.shape)
    flakes=np.maximum(0,pores-1.34)
    value=np.clip(1-.193*annual-.592*eye+.096*np.cos(tau*(11*v+x))+.069*np.cos(tau*(5*z-3*x))-.143*flakes+.047*grain,.23,1.45)
    nm=ridge(c.zone+'_Floor',value*.399-.116*flakes,.467+.092*(1-value)+.061*flakes+.041*grain,0,.792)
    for key,tint in [('Pear','a66843'),('PearDark','935b3c'),('PearGold','b17146')]:
        # 三种上蜡深浅，木料剖面方向一致。配套法线和粗糙度只存一套。
        paint(flat(c,key,tint),image(c.zone+'_'+key,value[:,:,None]**1.35*rgb(tint)),nm,(2.14,.819))

def deck(c):
    c.collection('FloorBoards')
    mill(c)
    g=c.frame(None,'Floor')
    c.lathe(g,'Subfloor','Join',(0,0,0),[(2.8,-.082),(2.815,-.072),(2.815,-.0285)],104)
    rng=Random(813)
    r=2.813
    # 随料宽错开板缝，缝口收在圆角下方，避免反射侧光把长缝读成一串断点。
    border=lambda k:k*.142+.0058*sin(4.4*k)+.0037*cos(k*1.751)
    for k in range(-20,20):
        low=max(-r+.0001,border(k)+.00016)
        high=min(r-.0001,border(k+1)-.00016)
        span=lambda z:sqrt(max(.0,r*r-z*z))
        limit=min(span(low),span(high))
        x=-limit
        first=True
        while True:
            next_x=x+(rng.uniform(.48,1.41) if first else rng.uniform(1.165,1.921))
            last=next_x>limit-.174
            points=[];faces=[]
            # 实木条的边缘按圆楼板逐行裁圆，预留不足 1 毫米的干缩拼缝。
            n=10 if first or last else 1
            for i in range(n+1):
                z=low+(high-low)*i/n
                a=-span(z) if first else x+.00044
                b=span(z) if last else next_x-.00044
                h=-rng.uniform(.00001,.00016)
                points.extend(((a,h,z),(b,h,z),(b,-.0284,z),(a,-.0284,z)))
            faces=pairgrid(n+1,4,False,True)
            faces.extend([(0,1,2,3),tuple(reversed(range(4*n,4*n+4)))])
            tint=rng.choice(['Pear','Pear','Pear','Pear','PearDark','PearGold'])
            ob=c.mesh(g,'TongueBoard',tint,points,faces,bevel=.0014,cut=3)
            u=rng.random();v=rng.random()
            a=rng.choice([-1,1])*rng.uniform(.81,1.025)
            b=rng.choice([-1,1])*rng.uniform(.7,1.3)
            for loop in ob.data.uv_layers.active.data:
                x0,z0=loop.uv
                loop.uv=x0*a+u,z0*b+v+rng.uniform(-.0001,.0001)
            if not last and rng.random()<.74:
                for s in (-1,1):
                    pos=(next_x-.019+rng.uniform(-.002,.002),-.00072,(low+high)*.5+s*.044+rng.uniform(-.0013,.0013))
                    c.lathe(g,'FloorPin','Iron',pos,[(.0047,-.004),(.0047,.001),(.0036,.00127)],9)
            if last:break
            x=next_x;first=False

def masonry(c,g,lo,hi,j):
    rng=Random(619*j+40)
    def line(u,k):
        course=[-.014,.22,.472,.621,.906,1.107,1.38,1.677,1.843,2.153]
        return course[k]+.025*sin(6*u+1.47*k)+.013*cos(u*18-3*k)+.004*cos(u*57+k) if k and k<9 else course[k]
    # 内层连续抹灰和外侧实心砌料，正面留手凿的耳角与分层灰缝。
    c.arc(g,'Mortar','Lime',lo,hi,2.807,1.074,2.162,.099,.0025,n=12)
    for k in range(9):
        cuts=rng.choice([2,3,3,4]) if k in [2,6,7] else rng.choice([2,2,3,3])
        lengths=[rng.uniform(.49,1.42) for _ in range(cuts)]
        steps=[sum(lengths[:i])/sum(lengths) for i in range(cuts+1)]
        for s,e in zip(steps,steps[1:]):
            a=lo+s*(hi-lo)+.00071
            b=lo+e*(hi-lo)-.00071
            phase=rng.random()*tau
            nick=rng.uniform(.0065,.018)
            h=c.arc(g,'Ashlar',rng.choice(['Sand','Blush','Shell']),a,b,2.784,.239*(k+.5),.235,.085,nick,n=7,cut=2)
            h.data.uv_layers.active.name='UVMap'
            for no,pt in enumerate(h.data.vertices):
                t=a+(b-a)*(no//4)/7
                q=no%4 in (1,2)
                side=-1 if q else 1
                edge=gauss((no//4-2.3-phase*.53)/.9)**2
                y=line(t,k+int(q))+side*(.0013+.0021*(.5+.5*sin(phase*4+no//4*1.612))+.0053*edge)
                r=2.7425+.005*sin(t*25+phase)+.0021*cos(92*t+phase*4-y) if no%4<2 else 2.8265
                r+=.0048*cos(t*9+phase*1.3)+.0032*sin(t*119+phase*1.83)+.0067*edge
                px,py,pz=polar(t,r,y)
                pt.co=(px-h.location.x,-pz-h.location.y,py-h.location.z)
            h.data.update()
    for name,mat,r,y,w,d in [('Skirt','Walnut',2.743,.068,.136,.074),('Capping','Oak',2.719,.135,.029,.084),('Quarter','Honey',2.694,.149,.009,.052)]:
        # 踢脚线的断口置于拱门石脚内部，不随石墙贯穿门板。含弧深时最小净宽大于 1.45 米。
        center=pi+radians(c.ctx.layout['door']['angle'])
        for a,b in [(lo,min(hi,center-.281)),(max(lo,center+.281),hi)]:
            if b-a>.0004:c.arc(g,name,mat,a,b,r,y,w,d,.0037,n=max(3,round((b-a)*32)),cut=2)

def roofpoint(a,t,dy=0):
    return polar(a,2.79*cos(t),2.135+.86*sin(t)+dy)

def beam(c,g,a):
    def along(t,side,reach):
        x,y,z=roofpoint(a,t,-.024)
        f=.86*cos(t);k=2.79*sin(t);d=hypot(f,k)
        return x+side*cos(a)+reach*f*sin(a)/d,y-reach*k/d,z-side*sin(a)+reach*f*cos(a)/d
    path=[(.072,-.041),(.078,.047),(.075,.071),(.067,.083),(.046,.089),(-.046,.089),(-.067,.083),(-.075,.071),(-.078,.047),(-.072,-.041)]
    def strip(tag,mat,fr,to,n,scale):
        pos=[];uv=[]
        for j in range(n+1):
            t=fr+(to-fr)*j/n
            for i,(x,y) in enumerate(path):
                pos.append(along(t,x*scale,y*scale));uv.append((t*1.92+.52*a,i*.041))
        m=len(path)
        fs=pairgrid(n+1,m,False,True)
        fs.extend([tuple(range(m)),tuple(reversed(range(m*n,m*(n+1))))])
        c.mesh(g,tag,mat,pos,fs,uv,smooth=True,sharp=True)
    strip('BentRib','Oak',0,1.467,31,1)
    for s in [-1,1]:
        c.tube(g,'RibBead','Honey',section(lambda u:along(u*1.437,s*.055,.088),31),.0058,7)
    for t in [.131,.823,1.318]:
        strip('BentStrap','Brass',t-.016,t+.016,2,1.061)
        for h in [-.014,.014]:
            c.tube(g,'Hem','Gold',[along(t+h,u*1.062,v*1.063) for u,v in path[1:-1]],.0018,5)
    for j in range(7):
        c.oval(g,'RibStud','Brass',along(.147+j*.183,0,.091),(.0108,.0108,.0108),9,5)

def lid(c,g,a,b):
    # 每块弧板是可编辑中性面和独立厚度，木纹沿环向铺设。内侧约束保持与光鲸投影面的距离。
    lines=[0,.181,.334,.458,.57,.682,.775,.863,.951,1.036,1.118,1.202,1.284,1.366,1.452]
    for i,(lo,hi) in enumerate(zip(lines,lines[1:])):
        def panel(u,v):
            h=[0,.077,.52,.923,1][round(v*4)]
            return roofpoint(a+u*(b-a),lo+(hi-lo)*h,.003 if v in [0,1] else -.0017)
        # 正面朝楼下，厚度向外。窄坡口在木材本身留出。
        ob=c.grid(g,'BlueBarrel','Marine',10,4,panel,lambda u,v:((a+u*(b-a))*2.79*cos(lo)/.861+.37*i,v*.56+i*.302),flip=True)
        shell=ob.modifiers.new('BoardDepth','SOLIDIFY')
        shell.thickness=.038;shell.offset=-1
    beam(c,g,a)

def architecture(c,A):
    c.collection('Cutaway')
    sleeve=None
    ends=[-A,A]+[A+(tau-2*A)*k/12 for k in range(1,13)]
    for i,(a,b) in enumerate(zip(ends,ends[1:])):
        wall=c.frame(None,'Wall%02d'%i);roof=c.frame(None,'Vault%02d'%i)
        if i:masonry(c,wall,a,b,i)
        if a<4.559<b:sleeve=wall
        for tag,mat,r,h,w,d in [('Plate','Walnut',2.762,2.096,.142,.217),('BrassStrip','Brass',2.642,2.091,.091,.027),
                               ('GoldTop','Gold',2.622,2.138,.008,.014),('GoldBack','Old',2.622,2.044,.008,.014)]:
            c.arc(wall,tag,mat,a,b,r,h,w,d,min(w,d)*.139,cut=2)
        count=round((b-a)*14)
        for k in range(count):
            c.oval(wall,'PlateStud','Brass',polar(a+(k+.5)*(b-a)/count,2.623,2.092),(.013,.013,.013),9,5)
        pieces=1 if i else 4
        for k in range(pieces):lid(c,roof,a+(b-a)*k/pieces,a+(b-a)*(k+1)/pieces)
        for tag,mat,r,h,w,d in [('Coaming','Oak',1.775,2.718,.081,.066),('Lip','Brass',1.74,2.697,.007,.007),('Collar','Brass',.44,2.896,.079,.093)]:
            c.arc(roof,tag,mat,a,b,r,h,w,d,min(w,d)*.119,cut=2)
    apex=c.frame(None,'Compass')
    c.lathe(apex,'Cap','Brass',(0,0,0),[(.393,2.866),(.439,2.891),(.446,2.916),(.419,2.949),(.398,2.979)],80)
    c.lathe(apex,'Boss','Marine',(0,0,0),[(.366,2.842),(.376,2.853),(.377,2.872)],76)
    for y,r in [(2.838,.351),(2.879,.382)]:c.tube(apex,'RopeRing','Gold',ring_pts(r,y,72),.0106,9,True)
    if getattr(c.ctx,'porthole',False):
        from porthole import fitting
        fitting(c,sleeve,False)
    for j in range(20):
        c.oval(apex,'RoseStud','Gold',polar(j*tau/20,.307,2.841),(.011,.008,.011),8,4)
    for j in range(8):
        k=c.frame(apex,'Point',(0,2.845,0),j*pi/4)
        d=.251 if j%2==0 else .166
        pos=[(0,0,-d),(-.047,0,-.058),(0,0,-.024),(.047,0,-.058),(0,-.024,-.071)]
        c.mesh(k,'Facet','Gold' if j%2==0 else 'Brass',pos,[(0,1,2,3),(1,0,4),(2,1,4),(3,2,4),(0,3,4)],flip=True)
    c.oval(apex,'Hub','Gold',(0,2.837,0),(.052,.024,.052),24,8)

def build(ctx):
    c=Mold(ctx)
    wood(c);brass(c);stone(c)
    deck(c)
    architecture(c,radians(ctx.layout['window']['angle']))
    threshold(c,radians(ctx.layout['door']['angle']))
    fixtures(c)
    cabinet(c,ctx.layout['cabinet'])
