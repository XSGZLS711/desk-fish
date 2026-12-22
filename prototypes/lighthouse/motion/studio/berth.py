"""卧铺的圆顶、木工、帘布、壁灯、舷窗和睡前书架。卧铺的局部 +X 朝床尾，+Z 朝房心。"""
from math import sin,cos,sqrt,pi,tau,atan2
from textile import ease,curve
from joinery import shader

def frame(w,body):
    w.section('Cabinet')
    g=w.node('Cabinet',body)
    w.board('BirchBase',g,w.dark,(0,.104,-.025),(1.652,.185,1.068),.011)
    for s in [-1,1]:
        k='Head' if s<0 else 'Foot'
        stile=w.node(k+'Stile',g,(s*.805,.117,0))
        w.board(k+'Mortise',stile,w.wood,(0,0,0),(.082,.226,1.169),.008,2)
        w.board(k+'Shoe',stile,w.iron,(0,-.087,0),(.088,.06,1.176),.007)
        w.board(k+'Plinth',stile,w.copper,(0,-.064,0),(.092,.009,1.181),.003)
        rail=w.node(k+'Rail',g,(0,.115+s*.096,.58))
        w.board(k+'Edge',rail,w.wood,(0,0,0),(1.532,.038,.056),.006)
        w.board(k+'Bead',rail,w.lip,(0,s*.011,.025),(1.535,.009,.012),.004)
        w.board(k+'Tenon',g,w.dark,(s*.251,.119,.574),(.027,.158,.052),.004,1)
    for i in range(3):
        k='Locker'+str(i)
        drawer=w.node(k,g,((i-1)*.502,.115,.58))
        w.board(k+'Box',drawer,w.dark,(0,0,-.027),(.469,.145,.07),.006)
        w.board(k+'Face',drawer,w.wood,(0,0,.009),(.459,.122,.017),.004)
        for side in [-1,1]:
            tag=k+('A' if side<0 else 'B')
            w.board(tag+'Vertical',drawer,w.lip,(side*.227,0,.018),(.014,.133,.009),.004,1)
            w.board(tag+'Horizontal',drawer,w.lip,(0,side*.06,.018),(.448,.013,.009),.003)
            for j in [0,1]:
                w.ball(tag+'Nail'+str(j),drawer,w.copper,(side*.228,(2*j-1)*.061,.022),(.0038,.0038,.0025),7)
        pull=w.node(k+'Pull',drawer,(0,-.012,.021))
        def hood(u,v):
            a=u*pi;h=v*pi/2
            return .057*cos(a)*cos(h),.044*sin(a)*cos(h),.027*sin(h)
        w.panel(k+'Cup',pull,w.copper,26,8,hood,cyclic=False)
        w.rope(k+'Brim',pull,w.brass,lambda t:(.057*cos(pi*t),0,.027*sin(pi*t)),.0025,23)
        w.rope(k+'Seam',pull,w.iron,lambda t:hood(t,0),.0032,26)
        for j in [0,1]:w.disc(k+'Rivet'+str(j),pull,w.brass,((j*2-1)*.06,.004,.001),.005,.006,2,10)

R,H=.891,.835
def reach(a):return .614-.48*max(0,cos(a))**2

def arch(w,body):
    w.section('Arch')
    g=w.node('Canopy',body)
    # 由短弧楔块拼成的圆木檐口。每一节都有榫面和沿圆弧的木纹。
    steps=14
    for i in range(steps):
        start=i*pi/steps+.00056;end=(i+1)*pi/steps-.00056
        profile=[(-.068,-.043),(-.068,.047),(-.06,.059),(-.05,.065),(.041,.065),(.058,.059),(.068,.041),(.068,-.034)]
        verts=[];faces=[];uv=[]
        for j in range(8):
            angle=start+(end-start)*j/7
            for r,h in profile:verts.append(((R+r)*cos(angle),H+(R+r)*sin(angle),reach(angle)+h))
        for j in range(7):
            for k in range(8):
                a=j*8+k;b=j*8+(k+1)%8
                faces.append((a,b,b+8,a+8))
                uv.append([(i*.24+j*.033,k*.065),(i*.24+j*.033,(k+1)*.065),(i*.24+(j+1)*.033,(k+1)*.065),(i*.24+(j+1)*.033,k*.065)])
        for j in [0,7]:
            order=list(range(8)) if not j else list(reversed(range(8)))
            faces.append(tuple(8*j+i for i in order));uv.append([(profile[k][0],profile[k][1]) for k in order])
        w.mesh('Voussoir'+str(i),g,w.wood if i%3 else w.lip,verts,faces,uv,smooth=False)
        a=(start+end)/2
        w.ball('DomeNail'+str(i),g,w.brass,(R*cos(a),H+R*sin(a),reach(a)+.064),(.009,.009,.006),10)
    for j,r in enumerate([R-.047,R+.042]):
        w.rope('ArchEdge'+str(j),g,w.dark,lambda t:(r*cos(pi*t),H+r*sin(pi*t),reach(pi*t)+.064),.0086,98,8)
        w.rope('ArchBead'+str(j),g,w.lip,lambda t:(r*cos(pi*t),H+r*sin(pi*t),reach(pi*t)+.069),.0056,98,8)
    for side in [-1,1]:
        label='Head' if side==-1 else 'Foot'
        post=w.node(label+'Post',g,(side*R,0,reach(pi if side<0 else 0)))
        w.board(label+'Oak',post,w.wood,(0,H/2,0),(.136,H,.121),.009,1)
        for j,x in enumerate([-.047,.042]):
            w.board(label+'Rail'+str(j),post,w.lip,(x,H/2,.062),(.012,H,.014),.006,1)
        for j,h in enumerate([.052,.8]):
            w.board(label+'Cap'+str(j),post,w.copper,(0,h,0),(.143,.069,.132),.006)
            for k in [0,1]:w.board(label+'Fillet'+str(j)+str(k),post,w.brass,(0,h+(2*k-1)*.03,0),(.147,.007,.138),.003)
        for j in range(5):
            w.disc(label+'PostPin'+str(j),post,w.brass,(0,.129+.146*j,.061),.008,.005,2,12)
    # 背衬在屋墙之前，装板在里侧，相邻板留出可见企口。
    for j in range(18):
        def plank(u,v):
            a=pi*(j+.007+.986*u)/18
            rad=R+.014+.005*cos(2*pi*u)
            return rad*cos(a),H+rad*sin(a),reach(a)*(1-v)-.54*v
        w.panel('Lining'+str(j),g,w.lining,4,4,plank,(.21,1.12),cyclic=False)
    for j in range(9):
        w.board('Headboard'+str(j),g,w.wood,(-.886,.415,-.464+.122*j),(.071,.832,.121),.006,1)
    for j,y in enumerate([.286,.796]):
        w.board('Lintel'+str(j),g,w.dark,(-.847,y,.021),(.037,.063,1.087),.007,2)
    for i in [0,1]:
        def support(t):
            a=t*pi;k=.24 if i else .855
            return (R*cos(a),H+R*sin(a),reach(a)*(1-k)-.54*k)
        w.rope('Rib'+str(i),g,w.dark,support,.012,58,8)

def curtains(w,body):
    w.section('Tassels')
    for side in [-1,1]:
        tag='Head' if side<0 else 'Foot'
        curtain=w.node(tag+'Drapes',body)
        end=.183 if side<0 else .317
        depth=.714 if side<0 else .244
        def drape(u,v):
            a=.212+u*.898
            high=H+.877*sin(a)
            y=end+v*(high-end)
            t=ease((y-.736)/(high-.736))
            p=tau*5.9*u+.75*sin(5.6*v-.39)+.32*cos(3.64*u+6*v)
            taper=.31+.69*ease((abs(y-.736)-.031)/.084)
            roll=(.029*cos(p)+.007*sin(2.03*p)+.0024*sin(3.94*p))*(.83+1.1*abs(y-.736))*taper*(1-v**9)
            x=(.792+(.5-u)*(.114+.39*max(0,.736-y)))*(1-t)+t*.873*cos(a)
            z=depth*(1-t)+t*(reach(pi-a if side<0 else a)-.056)
            return side*x+.37*roll,y+.011*(1-v)**6*cos(p),z+roll
        w.panel(tag+'Velvet',curtain,w.ink,88,46,drape,(3.72,11.4),cyclic=False,reverse=side>0)
        for i in range(2):
            w.rope(tag+'VelvetEdge'+str(i),curtain,w.braid,lambda t:drape(i,t),.0048,47)
            w.rope(tag+'VelvetCord'+str(i),curtain,w.braid,lambda t:drape(t,.018*i),.0032,84)
        # 缝线与内层翻边保持在紧束下方，给绳结两侧的开口留一层背光的布。
        def underside(u,v):
            x,y,z=drape(.67+.33*u,v)
            return x-side*.021*u,y+.015*(1-v),z-.037
        w.panel(tag+'VelvetLining',curtain,w.braid,22,35,underside,(1.1,10),cyclic=False,reverse=side>0)
        w.rope(tag+'NarrowBraid',curtain,w.ink,lambda t:underside(1,t),.0056,44)
        chords=[]
        for k in range(1,8):
            chords.append([drape(k*.12,j/44) for j in range(45)])
        w.piping(tag+'TuftLine',curtain,w.braid,chords,.0011,5)
        for i in range(8):
            x,y,z=drape(i/7,1)
            w.rope(tag+'Ring'+str(i),curtain,w.copper,lambda t:(x,y+.013+.021*sin(t*tau),z+.022*cos(t*tau)),.003,14,5)
        tie=w.node(tag+'Tie',curtain,(side*.792,.736,depth))
        for i in range(3):
            def twist(t):
                a=tau*t;b=10*a+tau*i/3
                return (.067+.005*cos(b))*cos(a),.008*sin(b)-.015*sin(a),(.027+.004*cos(b))*sin(a)
            w.rope(tag+'Braid'+str(i),tie,w.cord if i!=2 else w.knot,twist,.0073,68,6)
        for j in [0,1]:
            x=(2*j-1)*.017
            y=-.048-.027*j
            k=tag+'Pendant'+str(j)
            w.rope(k+'Hitch',tie,w.knot,[(.004,-.013,.022),(.003,-.024,.043),(x,y,.05)],.0061,11)
            w.ball(k+'Knot',tie,w.cord,(x,y,.051),(.016,.019,.017),14)
            w.disc(k+'Band',tie,w.brass,(x,y-.017,.051),.012,.011,1,17)
            paths=[]
            for i in range(14):
                a=tau*i/14
                paths.append([(x+(.006+.016*t)*cos(a)-side*.017*t*t,y-.021-(.138+.004*sin(3*a))*t,.05+(.007+.014*t)*sin(a)+.015*t) for t in [0,.21,.49,.78,1]])
            w.piping(k+'Skirt',tie,w.knot,paths,.0041,5)

def lamp(w,body):
    w.section('ReadingLight')
    g=w.node('Light',body,(-.686,1.154,-.152))
    for i,(r,p,material) in enumerate([(.077,-.159,w.iron),(.066,-.145,w.brass),(.054,-.132,w.dark),(.034,-.121,w.copper)]):
        w.disc('Plate'+str(i),g,material,(p,.076,.015),r,.019,0)
    w.rope('Elbow',g,w.brass,[(-.123,.076,.015),(-.065,.083,.008),(-.024,.097,0),(-.003,.082,0),(0,.053,0)],.011,24,11)
    w.lathe('Swivel',g,w.copper,(0,.037,0),[(.031,-.007),(.035,-.004),(.036,.008),(.024,.013),(.026,.024),(.013,.032)],28)
    shade=[(.103,-.083),(.113,-.086),(.119,-.082),(.119,-.076),(.106,-.059),(.099,-.034),(.083,-.016),(.059,.004),(.047,.012),(.045,.029),(.036,.034)]
    w.lathe('Bell',g,w.copper,(0,0,0),shade,40,cap=False)
    for j,(r,y) in enumerate([(.116,-.08),(.046,.022),(.037,.037)]):
        w.rope('RolledEdge'+str(j),g,w.brass,lambda t:(r*cos(t*tau),y,r*sin(t*tau)),.0041,42)
    milk=w.mat('Glass',0xffeac9,.318)
    core=shader(milk)
    core.inputs['Emission Color'].default_value=(1.,.614,.293,1.)
    core.inputs['Emission Strength'].default_value=1.82
    w.disc('Diffuser',g,milk,(0,-.081,0),.111,.006)
    w.ball('Bulb',g,milk,(0,-.082,0),(.061,.033,.061))
    for i in range(10):w.ball('Boss'+str(i),g,w.brass,(.046*cos(tau*i/10),.019,.046*sin(tau*i/10)),(.004,)*3,7)
    w.rope('ChainCord',g,w.iron,[(-.082,.079,.017),(-.088,.006,.024),(-.087,-.11,.019)],.0019,16)
    w.lathe('Pull',g,w.brass,(-.087,-.111,.019),[(.002,-.012),(.009,-.006),(.007,.002),(.003,.011)],12)

def afterglow(w):
    # 同一方位的粉色薄雾与暮紫散射，天顶留浅的层云，近处间断银浪随深度收进水线。
    import bpy
    import numpy as np
    n=256
    y,x=(np.indices((n,n))+.5)/n-.5
    h=y+.052
    def unit(t):
        q=np.clip(t,0,1)
        return q*q*(3-2*q)
    def mix(a,b,t):
        return a+(b-a)*t[:,:,None]
    drift=y+.019*np.sin(5*x+y)+.008*np.cos(11*x-18*y)
    cloud=np.sin(25*drift+1.6*np.sin(3*x+3*y))
    cloud+=.48*np.sin(66*drift+2*np.sin(9*x))+.25*np.cos(19*x+118*drift)+.23*np.sin(230*drift-3*x)
    sky=mix(np.array([246,152,128]),np.array([116,92,149]),unit(h/.316))
    sky=mix(sky,np.array([63,57,107]),unit(h/.676))
    sky=mix(sky,np.array([231,163,169]),unit((cloud+.16)/1.42)*unit(h/.134)*.57)
    # 倾斜波峰形成断开的亮边，远岸不另加与主窗不符的日轮。
    dist=np.log(.062+np.maximum(-h,0))
    rip=np.sin(126*dist+np.sin(21*x+5*y))+.79*np.cos(64*dist+9*x+.9*np.sin(39*x))
    rip+=.39*np.sin(71*x-155*dist)
    sea=mix(np.array([175,112,139]),np.array([62,86,128]),unit(-h/.397))
    sea=mix(sea,np.array([233,161,139]),unit((rip-.34)/1.8)*.73)
    data=np.ones((n,n,4),dtype='f')
    data[:,:,:3]=mix(sea,sky,unit((h+.001)*350))/255
    image=bpy.data.images.new(w.full('HarbourDusk'),width=n,height=n,alpha=False)
    image.pixels.foreach_set(data.ravel());image.update();image.pack()
    m=w.mat('OpenSea',0x100f1e,.67)
    tree=m.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image;tex.location=(-453,8)
    bsdf=shader(m)
    tree.links.new(tex.outputs['Color'],bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value=1.62
    return m

def cabin(w,body):
    w.section('Port')
    port=w.node('Porthole',body,(-.374,1.114,-.53),.273)
    profile=[(.175,-.034),(.177,.034),(.184,.041),(.215,.037),(.232,.019),(.232,-.043),(.22,-.058),(.176,-.059),(.175,-.034)]
    w.lathe('PortholeFrame',port,w.wood,(0,0,0),profile,66,2,cap=False)
    for j,(r,z) in enumerate([(.182,.042),(.226,.026)]):
        w.rope('PortholeRing'+str(j),port,w.brass if not j else w.copper,lambda t:(r*cos(t*tau),r*sin(t*tau),z),.0061,68)
    if not getattr(w.ctx,'porthole',False):
        n=64
        points=[(0,0,.03)]+[(.178*cos(i*tau/n),.178*sin(i*tau/n),.03) for i in range(n)]
        faces=[(0,i+1,(i+1)%n+1) for i in range(n)]
        # 原生母版和室外晚霞同向；sRGB 色带仅用来渲染母版。实时版改由完整海天在此圆窗采样。
        uv=[[((x/.36)+.5,(y/.36)+.5) for x,y,z in (points[k] for k in f)] for f in faces]
        pane=w.mesh('SeaWindow',port,afterglow(w),points,faces,uv)
        pane.visible_shadow=False
        pane['heading']=pi/2-.273
    for j in range(12):
        w.disc('Rivet'+str(j),port,w.brass,(.205*cos(j*pi/6),.205*sin(j*pi/6),.037),.008,.009,2,8)
    w.disc('Pivot',port,w.copper,(.195,.016,.062),.015,.045)
    w.board('Latch',port,w.brass,(.21,.015,.081),(.063,.019,.014))
    shelf=w.node('BookRail',body,(-.577,.672,-.448))
    w.board('Ledge',shelf,w.wood,(0,0,0),(.44,.042,.204),.008)
    w.board('LedgeTrim',shelf,w.lip,(0,.008,.103),(.44,.014,.014),.004)
    for j in [-1,1]:
        w.rope('Stay'+str(j+1),shelf,w.copper,[(j*.15,-.114,-.085),(j*.15,-.068,-.012),(j*.15,-.017,.069)],.0062,9)
    for i in range(7):
        h=.156+.019*cos(i*5)
        book=w.node('Story'+str(i),shelf,(-.16+.052*i,.021+h/2,.004))
        material=[w.ink,w.wood,w.braid,w.dark][i%4]
        w.board('BookBlock'+str(i),book,w.ivory,(0,0,-.007),(.039,h-.009,.125),.002)
        w.board('BookBack'+str(i),book,material,(0,0,.059),(.046,h,.009),.004,1)
        for k in [0,1]:
            w.board('BookCover'+str(i)+str(k),book,material,(.021*(2*k-1),0,-.005),(.004,h,.14),.001)
            w.board('BookGold'+str(i)+str(k),book,w.brass,(0,(h*.5-.021)*(2*k-1),.063),(.041,.004,.002),.001)
