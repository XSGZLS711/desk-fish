"""按纸样裁片、放缝与包绳的窗座软装。支承目标在米制坐面定义，缝边向内退，避开书与鞋底。"""
from loft import sin,cos,pi,tau,sqrt,hypot,exp,gauss,soft,polar,pairgrid,ring_pts,section
from dyes import flat,image,paint,rgb
import numpy as np

def edges(n,m):
    return ([(i,0) for i in range(n)]+[(n,j) for j in range(m)]+
            [(i,m) for i in range(n,0,-1)]+[(0,j) for j in range(m,0,-1)])

def seam(c,parent,label,mat,path,r=.00052,skip=0):
    # 两线锁边，间距按弧长计算，拐角仍有针距。旧化蓝线避免像白色虚线描边。
    from mathutils import Vector
    lines=[]
    pts=[Vector(t) for t in path]
    cur=pts[-1] if not skip else pts[0]
    gap=.00685
    for p in pts:
        d=p-cur;L=d.length
        if L<.003:cur=p;continue
        step=max(1,round(L/gap))
        for j in range(step):
            lines.append([tuple(cur+d*((j+.13)/step)),tuple(cur+d*((j+.83)/step))])
        cur=p
    if lines:c.cord(parent,label,mat,lines,r,4)

def pad(c,parent,a,b,i):
    g=c.frame(parent,'Pad%02d'%i)
    n=28;m=48
    def face(s,t):
        u=.5-.5*cos(pi*s);v=.5-.5*cos(pi*t)
        x=2*u-1;y=2*v-1;ax=abs(x);ay=abs(y)
        mid=2.135+.514*y;hw=mid*(b-a)*.5-.00138
        d=max(0,.011-(1-ax)*hw);e=max(0,.011-(1-ay)*.514)
        cut=max(0,1-.011/max(.0001,hypot(d,e)))
        distance=mid-(1 if y>0 else -1)*cut*e
        angle=(a+b)*.5-(x*hw-(1 if x>0 else -1)*cut*d)/distance
        # 承重中心依照手臂、足跟与书脊共同核定的轮廓，外沿由绷带重新收口。
        body=max(.0,(1-x*x)*(1-y*y))**.47
        crease=.0019*gauss((ax-.79)/.024)+.0018*gauss((ay-.936)/.015)
        button=(gauss((x-.01)/.26)+.13*gauss((ax-.31)/.1))*(gauss((y+.52)/.104)+gauss((y-.52)/.104))
        # 边缘处缝线牵引随受力点聚集。中间整幅布放松，只保留少量自然起伏。
        corners=gauss((ax-.807)/.181)
        pull=gauss((x-.28*sin(i*4.4))/.176)
        end=.0014*ay**6*(.32+corners+pull)*sin(s*(31+.61*i)+sin(s*11+i)+y*4-i)
        side=.0028*ax**5*(.31+.63*gauss((ay-.56)/.14)+.52*ay**8)*sin(t*79+2.44*cos(t*12-i)+ax*3+i)
        flutter=side+end+.001*cos(s*21+t*5)
        h=.179+.0221*body-.009*button-crease+flutter-.005*(ax**12+ay**24)
        h-=.0057*ax**16+.0049*ay**25
        h+=.0011*(ax**10*sin(t*127+3*x+2.31*sin(11*t+i))+.78*corners*ay**13*sin(s*55+i+x))
        return polar(angle,distance,h)
    points=[];uv=[]
    for k in range(n+1):
        for j in range(m+1):
            p=face(k/n,j/m)
            points.append(p)
            uv.append(((1-cos(pi*k/n))*1.32+i*.149,(1-cos(pi*j/m))*3.81+.21*i))
    fs=pairgrid(n+1,m+1)
    rim=[k*(m+1)+j for k,j in edges(n,m)]
    border=[points[j] for j in rim]
    cx,cy,cz=polar((a+b)/2,2.135,.145)
    for ext,h in [(1.005,.88),(1.011,.48),(1.005,.111),(.992,0)]:
        low=[]
        for j in rim:
            x,y,z=points[j]
            low.append(len(points))
            points.append((cx+(x-cx)*ext,.132+(y-.132)*h,cz+(z-cz)*ext))
            u,v=uv[j];uv.append((u+.07*(1-h),v+.081*(1-h)))
        top=rim if h==.88 else prev
        for j in range(len(rim)):
            k=(j+1)%len(rim)
            fs.append((top[j],low[j],low[k],top[k]))
        prev=low
    fs.append(tuple(reversed(prev)))
    main=c.mesh(g,'SeatCloth%02d'%i,'Indigo',points,fs,uv,smooth=True,sharp=True)
    main['support']='windowSeat'
    c.tube(g,'BoundSeam','Blue',border,.00265,7,True)
    c.tube(g,'LowerWelt','DarkCord',[points[j] for j in prev],.00197,5,True)
    stitched=[face(.051+.898*k/n,.039+.922*j/m) for k,j in edges(n,m)]
    seam(c,g,'LockStitch','Piping',[(x,y+.00047,z) for x,y,z in stitched],.00048)
    # 小盘扣拉住绗棉，中央留给书胛，纽扣埋进凹面。
    for v in [1/3,2/3]:
        x,y,z=face(.501,v)
        c.oval(g,'Dimple','Blue',(x,y-.00135,z),(.0076,.0029,.0076),10,5)
        c.tube(g,'Knot','Piping',[(x-.002,y+.00181,z),(x+.002,y+.00181,z)],.00063,4)

def lumbar(c,parent,A):
    pieces=24
    # 腰靠下沿的连续底衬在分段滚边收窄处托住软包，不露出后方的木柜。
    c.arc(parent,'ApronLining','Indigo',-A,A,2.616,.183,.058,.123,.015,n=64,cut=3)
    c.arc(parent,'BackLining','Blue',-A,A,2.643,.237,.078,.058,.013,n=64,cut=2)
    for j in range(pieces):
        a=-A+A*j*2/pieces+.00032;b=-A+A*(j+1)*2/pieces-.00032
        path=[];tex=[]
        profile=[(0,.77),(.036,.925),(.121,.98),(.33,1.017),(.57,1.022),(.844,.994),(.962,.937),(1,.777)]
        for u,s in profile:
            for l in range(14):
                t=tau*l/14
                r=2.614+.067*cos(t)*s
                path.append(polar(a+(b-a)*u,r,.244+.049*sin(t)*s+.00156*sin(4*t-j+u*5)))
                tex.append((u*1.09+j*.37,t*.411))
        f=pairgrid(len(profile),14,False,True)
        f.extend([tuple(range(14)),tuple(reversed(range(len(path)-14,len(path))))])
        c.mesh(parent,'Bolster','Blue',path,f,tex,smooth=True,flip=False)
        c.tube(parent,'BolsterWelt','DarkCord',path[14:28],.00195,5,True)

def pillow(c,parent,label,mat,cord,p,w,h,d,yaw,roll,pitch,phase):
    g=c.frame(parent,label,p,yaw)
    n=44;m=42
    def shape(u,v,side):
        a,b=2*u-1,2*v-1
        x,z=abs(a),abs(b)
        # 枕皮在四个角向外翻。顺两层接缝给褶谷留空间，夹棉向外鼓。
        width=.5*w*a*(1-.124*z**2+.024*sin(7.1*b+phase))+.004*b
        high=.5*h*b*(1-.098*x**3+.013*sin(8*a-phase))
        fold=0
        for q,t in [(-.717,.264),(-.332,-.182),(.134,.43),(.641,-.278)]:
            line=(a-q+t*(1-z)*b+.044*sin(6*b+phase))/(.043+.068*(1-z))
            edge=(b-q+.57*t*(1-x)*a+.022*cos(7*a+phase))/(.039+.044*(1-x))
            fold+=.54*z**2.8*(gauss(line)-.32*gauss(line*.54))+.52*x**3*(gauss(edge)-.34*gauss(edge*.51))
        ripple=(.041*z**4*cos(39*a+sin(b*6)+phase)+.043*x**5*sin(29*b+phase+2*a))*(.45+.56*gauss((a-.697)/.24)+.42*gauss((b+.71)/.22))
        volume=max(0,(1-x*x)*(1-z*z))**.411
        nose=(.0025+.5*d*volume*(1+.076*b+.05*a-fold+ripple))*side+.013*a*b+.006*cos(7*b+phase)*x**3
        # 左下靠座处受压展平，绒面和包绳均贴合下缘。
        X=width*cos(roll)-high*sin(roll);Y=width*sin(roll)+high*cos(roll)
        Z=nose*cos(pitch)+Y*sin(pitch)
        height=Y*cos(pitch)-nose*sin(pitch)
        rest=p[1]-.200+height
        y=(rest+sqrt(rest**2+.000149))*.5-.003+.2-p[1]
        Z+=(.023-.011*a)*gauss(rest/.058)
        return X,y,Z
    verts=[];tex=[];faces=[]
    for s in (1,-1):
        shift=len(verts)
        for i in range(n+1):
            for j in range(m+1):
                u,v=i/n,j/m
                verts.append(shape(u,v,s))
                tex.append((u*w/.135+.058*sin(7*v+u*4)+phase,v*h/.135+.048*cos(3*u-5*v)))
        for f in pairgrid(n+1,m+1):
            faces.append(tuple(shift+idx for idx in (f if s==1 else reversed(f))))
    rim=[k*(m+1)+j for k,j in edges(n,m)]
    for j,t in enumerate(rim):
        nxt=rim[(j+1)%len(rim)]
        faces.append((t,t+shift,nxt+shift,nxt))
    c.mesh(g,'PillowSlip',mat,verts,faces,tex,smooth=True)
    weld=[shape(i/n,j/m,0) for i,j in edges(n,m)]
    c.tube(g,'PillowCord',cord,weld,.00347,7,True)
    for sign in [-1,1]:
        trace=[shape(i/n,j/m,sign) for i,j in edges(n,m)]
        c.tube(g,'FoldBack',cord,trace,.00135,5,True)
    seam(c,g,'SideStitch',cord,[shape(.027+.946*i/n,.027+.946*j/m,1) for i,j in edges(n,m)],.00069)

def blanket(c,parent,r):
    g=c.face(parent,'StripedThrow',.447,r)
    n=56;m=62
    def path(u,v):
        a=2*u-1
        fold=.0081*sin(u*24+.97*v)+.0043*sin(47*u+.7*sin(9*v))+.0039*sin(69*u-3*v)
        # 垂下的纬纱在弧面转角处向内缩，靠枕下按宽度收紧。
        x=.213*a*(1-.048*v)+.0062*sin(8*v+u)*v+.0025*sin(u*12+15*v)
        reach=.889*v
        angle=soft((reach-.108)/.092)*pi/2
        y=.054+min(.111,reach)+.038*sin(angle)
        ledge=max(0,reach-.2)
        z=.011+x*x/(2*r)+(.027+fold)*cos(angle)-ledge+.012*max(0,1-reach/.128)**2
        y+=.0036*sin(8*u+v*3)*exp(-reach*12)
        y+=sin(angle)*(.0022+fold*.73+.009*gauss((v-.35)/.12)*sin(14*u+v*4))
        if reach>.2:y=.201+(y-.201+sqrt((y-.201)**2+.000061))*.5
        if v>.48:y+=.002*sin(11*u+16*v)*soft((v-.48)/.2)
        # 靠背处沿用原铺面。垂边往左折拢，顺着木座的弧度绕开鞋跟与黄铜拉手。
        f=1-soft((-z-.05)/.50)
        a=.143*f
        X=x*(1-.51*f)
        Z=z+(X*X-x*x)/(2*r)+.011*soft((z+.005)/.031)
        # 靠鞋跟侧压平最低两道褶脊，保留上沿承重厚度。
        cap=.055-.012*soft((X-.012)/.057)
        d=Z-X*X/(2*r)-cap
        Z-=.5*soft((X+.021)/.037)*soft((.177-y)/.041)*(d+sqrt(d*d+.000016))
        y-=.91*max(0,y-.204)*f
        x,z=X*cos(a)+(Z-r)*sin(a),r+(Z-r)*cos(a)-X*sin(a)
        return x,y,z
    def st(u,v):
        return u*.426/.135+.025*sin(v*7+u),v*.889/.135+.026*sin(6*u+v*12)
    ob=c.grid(g,'DoubleWeave','Stripe',n,m,path,st)
    # 真实厚度由可编辑的布厚修改器提供，厚度往下，边绳单独缝合。
    mod=ob.modifiers.new('Lining','SOLIDIFY')
    mod.thickness=.0038;mod.offset=-.76
    for u in [0,1]:
        c.tube(g,'Selvedge','Twist',section(lambda v:path(u,v),m),.00281,7)
        seam(c,g,'Seam','Blue',section(lambda v:path(.013+u*.974,v),m),.0007,1)
    for v in [0,.009,.016,.994]:
        c.tube(g,'Herringbone','Twist',section(lambda u:path(u,v),n),.00174,5)
    twists=[];lashes=[]
    for j in range(36):
        u=(j+.5)/36;x,y,z=path(u,0)
        l=min(y-.004,.029+.014*(.5+.5*sin(4.37*j))+.004*cos(j*2.92))
        c.oval(g,'FringeKnot','Twist',(x,y-.004,z),(.0027,.0054,.0049),8,5)
        for k in range(3):
            def f(t):
                ang=t*13+k*tau/3+j
                return (x+.0014*cos(ang)+t*.0028*cos(23*u),y-.003-(l-.003)*t,z+.002*sin(ang)+.004*sin(t*5+j)*t)
            twists.append(section(f,10))
            X,Y,Z=f(1)
            lashes.append([(X,Y+.003,Z),(X+.002*cos(k*3+j),Y-.001,Z+.0017*sin(j+4*k))])
    c.cord(g,'FringeTwists','Thread',twists,.0015,5)
    c.cord(g,'FringeTips','Twist',lashes,.00084,4)

def furniture(c,g,A,r):
    c.collection('Upholstery')
    for j in range(8):pad(c,g,-A+j*A/4,-A+(j+1)*A/4,j)
    lumbar(c,g,A)
    blanket(c,g,r)
    pillow(c,g,'IndigoRest','Blue','Piping',(-1.068,.41,-2.061),.43,.456,.208,.947,.179,-.26,.23)
    pillow(c,g,'SailorRest','Stripe','Twist',(-1.014,.388,-1.711),.437,.413,.216,1.163,.135,-.301,.648)
    pillow(c,g,'SeaRest','Indigo','Piping',(1.084,.367,-2.014),.429,.352,.201,-.473,-.23,-.45,.3)
    pillow(c,g,'SmallRest','Blue','Thread',(.871,.31,-1.938),.316,.213,.153,-.473,.155,-.27,.67)

def print_color(name,kind,w=256):
    # 前后书页沿用航海小志的印刷风格，页边留透墨，锚线的弧与纸面本身分开。
    v,u=(np.indices((w,w))+.5)/w
    y=1-v
    paper=np.tile(rgb('ffefd5'),(w,w,1))
    def ink(mask,tint):
        paper[mask]=rgb(tint)
    def ellipse(cx,cy,r,h,col):ink(((u-cx)/r)**2+((y-cy)/h)**2<=1,col)
    def line(x1,y1,x2,y2,r,color):
        t=np.clip(((u-x1)*(x2-x1)+(y-y1)*(y2-y1))/((x2-x1)**2+(y2-y1)**2),0,1)
        ink((u-x1-t*(x2-x1))**2+(y-y1-t*(y2-y1))**2<r*r,color)
    region=(abs(u-.5)<.413)&(y>.093)&(y<.68)
    ink(region,'b6d0e2' if kind%2==0 else 'b1c4d4')
    ellipse(.734,.23,.075,.067,'ffe8b4')
    ink(region&(y>.403+.035*np.cos(u*14)+.017*np.cos(u*44)),'8893b1')
    ink(region&(y>.45+.033*np.sin(u*8)),'58739c')
    for j in range(4):
        ink(region&(abs(y-.523-j*.046+.007*np.cos(31*u+4*j))<.003),'d3e1ef')
    if kind==0:
        line(.46,.202,.46,.572,.009,'624336')
        ink((u>.47)&(y>.197+.89*(u-.47))&(y<.449+.157*(u-.47))&(u<.704),'fff7e3')
        ink((u<.438)&(y>.25+1.41*(.438-u))&(y<.487-.16*(.438-u)),'fbca88')
        ink((y>.521)&(y<.612)&(abs(u-.482)<.207-(y-.521)*.786),'8b4931')
        line(.295,.55,.67,.55,.008,'ffc166')
    elif kind==2:
        # 灯塔航图。岸线、星罗小岛、罗盘与航迹用同一张无外部输入的铜版画分色印出。
        ink(region,'b5d2d7')
        for j in range(1,9):
            ink(region&((abs(u-.1*j)<.0018)|(abs(y-.1*j)<.0018)),'91b5b9')
        contour=u-.34+.106*np.cos(12*y+.9)+.042*np.cos(29*y)+.018*np.sin(51*y)
        for delta,tint in [(.041,'d6e4de'),(.011,'567c80'),(0.,'d6b887'),(-.024,'96a283')]:
            ink(region&(contour<delta),tint)
        for x1,y1,s in [(.671,.507,.075),(.729,.39,.027),(.566,.548,.022)]:
            ellipse(x1,y1,s*1.1,s*.788,'507e7d')
            ellipse(x1,y1,s,s*.69,'e9ce93')
            ellipse(x1-.005,y1-.006,s*.74,s*.48,'98a681')
        for k in range(13):
            t=k/12
            ellipse(.351+.456*t,.232+.356*t+.082*sin(t*6),.007,.007,'913f2f')
        line(.403,.365,.422,.229,.022,'ffecce')
        line(.417,.256,.417,.283,.023,'9f432a')
        line(.383,.224,.455,.224,.013,'70472e')
        ellipse(.419,.2,.033,.018,'ac442b')
        ellipse(.765,.23,.094,.094,'fbefd4')
        for k in range(8):
            a=k*pi/4
            line(.765,.23,.765+cos(a)*(.078 if k%2==0 else .04),.23+sin(a)*(.078 if k%2==0 else .04),.006,'614432')
        line(.765,.229,.765,.15,.012,'a6442d')
    elif kind==3:
        # 鲸鱼故事的后半页。月光下的小帆船、浪尖和船灯都与纸的背面绑定。
        ink(region,'343a6d')
        ink(region&(y>.272+.031*np.sin(8*u)),'565481')
        ink(region&(y>.367+.035*np.cos(18*u)),'8681a5')
        ellipse(.713,.257,.095,.094,'f8da9f')
        ellipse(.716,.258,.075,.076,'fff5c8')
        for x,z in [(.271,.224),(.442,.171),(.553,.288),(.174,.325),(.846,.149),(.207,.17),(.59,.205),(.814,.353)]:
            line(x-.011,z,x+.011,z,.0033,'ffe4a4')
            line(x,z-.016,x,z+.016,.0033,'fff0c5')
        ink(region&(y>.425+.032*np.cos(10*u)+.009*np.sin(47*u)),'243666')
        for j in range(11):
            a=.419+j*.022
            ink(region&(abs(y-a+.008*np.cos(26*u+j*1.8))<.003)&(np.sin(27*u+3*j)>.018),'4a628a')
            mid=.722+.017*sin(7*j);d=.083-j*.0032+.014*sin(j*2)
            line(mid-d,a,mid+d,a,.0047,'e6a771' if j%2 else 'f9cb89')
        line(.384,.24,.384,.529,.007,'53272c')
        ink((u>.397)&(y>.242+1.16*(u-.397))&(y<.477-.046*(u-.397))&(u<.587),'ffe2ac')
        ink((u>.397)&(y>.242+1.16*(u-.397))&(y<.315+1.16*(u-.397))&(y<.474),'ffb977')
        ink((u<.365)&(y>.296+1.32*(.365-u))&(y<.469+.076*(.365-u)),'e78868')
        ink((y>.504)&(y<.575)&(abs(u-.402)<.195-(y-.504)*.91),'191c45')
        line(.213,.505,.592,.505,.009,'ca7357')
        line(.377,.251,.317,.23,.013,'c45048')
        ellipse(.311,.493,.021,.017,'faae5c')
        ellipse(.311,.49,.009,.009,'ffffae')
    else:
        ellipse(.445,.41,.219,.127,'374e84')
        line(.566,.451,.735,.374,.05,'374e84')
        line(.734,.373,.688,.299,.036,'374e84')
        line(.734,.373,.812,.312,.042,'374e84')
        ellipse(.413,.474,.157,.062,'aed5dc')
        ellipse(.316,.411,.017,.018,'2a1f33')
        ellipse(.322,.405,.007,.006,'faf4df')
        for j in range(3):ellipse(.364+.033*j,.21+.043*(j%2),.017,.014,'fff6dd')
    for k in range(4):
        for j in range(3):
            x=.12+.235*j
            line(x,.745+.042*k,x+.178+.028*sin(j*4+k),.745+.042*k,.0048,'a87857')
    grain=np.random.default_rng(130+kind).standard_normal((w,w))
    return image(name,paper*(1+.038*grain[:,:,None]))

def picture_book(c,layout):
    c.collection('PrintedLog')
    p=c.frame(None,'Book',layout['hinge'],layout['yaw'])
    w=layout['width']/.474
    d=layout['depth']/.227
    flat(c,'Leather','944432',.54)
    flat(c,'EdgeInk','bb865b',.679)
    flat(c,'Ivory','f4dfc5',.71)
    flat(c,'Case','543324',.63)
    for i in range(4):
        name='Print%d'%i
        paint(flat(c,name,'ffecd9'),print_color(c.zone+'_'+name+'Art',i))
    def surface(a,v,s,h):
        curl=h*h*.0067*gauss((v-.04)/.25)*gauss((a-.956)/.24)
        return (s*w*a*(.221+.010*h),.005+.014*h+.026*sin(a*pi)*exp(-a)*(h*.78+.22)+.006*gauss(a/.17)+.0027*h*cos((a*3+v)*pi)+curl,
                d*((.5-v)*(.218-.003*h)-s*.002*a))
    for s in [-1,1]:
        wing=c.frame(p,'Leaves',(s*.12*w,.003,0),0,0,-s*.018)
        c.box(wing,'Cover','Leather',(0,0,0),(.234*w,.007,.227*d),.003,cut=2)
        for k in [-1,1]:
            c.box(wing,'StampedCorner','Brass',(s*.109*w,0,.106*d*k),(.016*w,.0076,.014*d),.0018)
        # 五层书帖，纤薄页芯和边缝，末册保留完整插图。
        c.grid(p,'Frontispiece',('Print1' if s<0 else 'Print0'),24,12,
               lambda u,v:surface(u,v,s,1),lambda u,v:(u if s==1 else 1-u,v),flip=s<0)
        c.grid(p,'SpineBlock','Ivory',24,7,lambda u,v:surface(u,v,s,0),flip=s>0)
        for v in (0,1):
            c.grid(p,'Headband','Ivory',24,6,lambda u,h:surface(u,v,s,h),flip=(s>0)==(v==1))
            for i in range(1,6):
                c.tube(p,'Gathering','EdgeInk',section(lambda u:surface(u,v,s,i/6),24),.000372,4)
        c.grid(p,'Foredge','Ivory',12,8,lambda v,h:surface(1,v,s,h),flip=s<0)
        for i in range(1,6):
            c.tube(p,'Deckle','EdgeInk',section(lambda v:surface(1,v,s,i/6),12),.000383,4)
    c.tube(p,'Back','Case',[(0,.008,-.113*d),(0,.008,.113*d)],.007,14)
    rib=c.grid(p,'Ribbon','Leather',4,18,lambda u,v:((.012*(u-.5)+v*.042)*w,.028+.009*sin(v*2)-.029*v**8,(-.042+.196*v)*d),flip=True)
    rib.modifiers.new('Silk','SOLIDIFY').thickness=.00075
    # 翻页变形保留实物纸张节点的初始坐标与参数。两个有向表面都在工程中。
    for s in (1,-1):
        def sheet(u,v):
            x,y,z=surface(u,v,1,1)
            return x,y+.00161+s*.00018,z
        c.grid(p,'Recto' if s==1 else 'Verso','Print2' if s==1 else 'Print3',24,12,sheet,
               lambda u,v:(u if s==1 else 1-u,v),flip=s<0,center=(0,0,0))
