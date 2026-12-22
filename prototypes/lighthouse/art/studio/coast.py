"""潮线、岛路、完整灯室和远港。每个区域在母工程里可单独查看，室外物件保留原入口与室内相同轴线。"""
from loft import Mold,polar,section,pairgrid,ring_pts,sin,cos,pi,tau,radians,soft,sqrt,exp,hypot
from dyes import wood,flat,brass,rgb,image,ridge,paint
from random import Random
import numpy as np
from shelter import lighthouse
from village import village

SEA=-3.25
LAND=-1.187
def pos(a,r,y):return sin(a)*r,y,cos(a)*r
def radius(a):return 5.44+.57*sin(3*a+.69)+.49*cos(4*a-.53)+.246*sin(7*a-1.23)+.192*cos(11*a-.19)+.055*sin(26*a)
def bank(a,r):
    u=(r-3.42)/(radius(a)-3.42)
    access=1-soft((abs(r*sin(a-LAND))-.51)/.336) if cos(a-LAND)>.5 else 0
    rolling=.116*sin(a*5+r*2.34)+.095*cos(a*7-r*4.8)+.048*sin(a*31+r*6.31)
    h=-2.217+.219*soft((u-.01)/.45)+rolling
    under=1-soft((r-3.774)/.315) if cos(a+.61)>.817 else 0
    y=h+(SEA-h)*soft((u-.28)/.756)-.731*soft((u-.95)/.395)-.277*under
    return y+access*(min(y,-2.17-.887*soft((r-3.41)/1.441))-y)

def atmosphere(c):
    c.collection('Horizon')
    g=c.frame(None,'Atmosphere')
    n=256
    v,u=(np.indices((n,n))+.5)/n
    # 风场使反射沿波峰破碎。用横向无整排等相位的短波，远海让法线逐渐回归几何面。
    ripple=np.zeros_like(v)
    u0=u+.022*np.sin(tau*(v+u*2))+.013*np.sin(tau*(v*3-u))
    v0=v+.009*np.cos(tau*(u+v))+.007*np.sin(tau*(u*3-v*2))
    for i in range(1,24):
        ripple+=np.cos(tau*(round(.852*i*sin(i*1.53))*u0+round(i**1.44)*v0)+i*.367)/i**.625
    normal=ridge(c.zone+'_Sea',ripple,.165-.0084*ripple,.058,.652)
    dye=rgb('395882')*(.987+.027*ripple[:,:,None])
    mat=paint(flat(c,'Water','426f91'),image(c.zone+'_Swell',dye),normal,(4.,4.))
    tree=mat.node_tree
    water=tree.nodes.get('Principled BSDF')
    water.inputs['IOR'].default_value=1.31
    water.inputs['Specular IOR Level'].default_value=.163
    view=tree.nodes.new('ShaderNodeCameraData');view.location=(-1160,-885)
    fade=tree.nodes.new('ShaderNodeMapRange');fade.location=(-800,-887)
    fade.label='近浪与薄雾的过渡距离'
    fade.clamp=True
    fade.interpolation_type='SMOOTHSTEP'
    for key,val in [('From Min',18.),('From Max',53.),('To Min',1.),('To Max',.031)]:fade.inputs[key].default_value=val
    tree.links.new(view.outputs['View Distance'],fade.inputs['Value'])
    wave=next(p for p in tree.nodes if p.type=='NORMAL_MAP')
    tree.links.new(fade.outputs['Result'],wave.inputs['Strength'])
    # 掠射时会反照明亮日盘，叠一层蓝紫色水体散射，让远处镜面亮带渐隐。
    scattering=tree.nodes.new('ShaderNodeBsdfDiffuse')
    scattering.location=(268,-528);scattering.label='暮光中的深水散射'
    scattering.inputs['Color'].default_value=(*rgb('384680'),1)
    scattering.inputs['Roughness'].default_value=.67
    tree.links.new(wave.outputs['Normal'],scattering.inputs['Normal'])
    fog=tree.nodes.new('ShaderNodeMapRange');fog.location=(221,-878)
    fog.clamp=True;fog.interpolation_type='SMOOTHSTEP'
    for key,val in [('From Min',12.),('From Max',44.),('To Min',.077),('To Max',.87)]:
        fog.inputs[key].default_value=val
    tree.links.new(view.outputs['View Distance'],fog.inputs['Value'])
    mixNode=tree.nodes.new('ShaderNodeMixShader');mixNode.location=(604,14)
    output=next(o for o in tree.nodes if o.type=='OUTPUT_MATERIAL')
    output.location=(859,16)
    tree.links.new(fog.outputs['Result'],mixNode.inputs[0])
    tree.links.new(water.outputs['BSDF'],mixNode.inputs[1])
    tree.links.new(scattering.outputs['BSDF'],mixNode.inputs[2])
    tree.links.new(mixNode.outputs[0],output.inputs['Surface'])
    def section_width(t):
        q=t*2-1
        return q*(16+77*q**4)
    sea=c.grid(g,'WaterSurface','Water',184,184,lambda u,v:(section_width(u),SEA,section_width(1-v)),lambda u,v:(section_width(u)/5,section_width(1-v)/5))
    sea['sea_m']=SEA
    sea.visible_shadow=False
    # 三维天穹有母场景日落材质和日轮，交付版仍用同一张网格采样随时间变化的三维云场。
    # 静态母场景用相同的夕照方位。角坐标将云底压向地平，金边取自光源方向上的相邻密度。
    v,u=(np.indices((640,1536))+.5)/np.array([640,1536])[:,None,None]
    h=(v-.5)*np.pi
    t=(u-.5)*tau
    def unit(x):
        y=np.clip(x,0,1)
        return y*y*(3-2*y)
    def mix(a,b,s):
        return (1-s[:,:,None])*a+s[:,:,None]*b
    def noise(x,y,k,l,seed):
        rng=np.random.default_rng(seed)
        lattice=rng.random((l,k))
        x=x*k;y=y*l
        i=np.floor(x).astype(np.int32);j=np.floor(y).astype(np.int32)
        a=unit(x-i);b=unit(y-j)
        lower=lattice[j%l,i%k]*(1-a)+lattice[j%l,(i+1)%k]*a
        upper=lattice[(j+1)%l,i%k]*(1-a)+lattice[(j+1)%l,(i+1)%k]*a
        return lower*(1-b)+upper*b
    elev=np.maximum(h,0)
    sunward=np.maximum(0,np.cos(t-.172))
    d=np.sqrt(2*(1-np.cos(t-.172))+(h-.044)**2)
    base=mix(rgb('9c657e'),rgb('ff7b38'),sunward**8)
    col=mix(base,rgb('3e4189'),1-np.exp(-elev*10.4))
    col+=np.exp(-((h-.088)*15.7)**2)[:,:,None]*np.array([.142,.009,.024])
    col+=(np.exp(-d*8.63)*.51+np.exp(-d*24)*.61)[:,:,None]*np.array([1,.625,.132])
    # 垂直压缩两层云团，泄出局部蓝天，避免把整张天空做成等密度横带。
    h1=.243*np.log1p(elev*11.68)+.64
    u1=u+.016*noise(u,h1,8,9,417)
    h2=h1+.117*noise(u,h1,31,9,501)
    cloud=np.zeros_like(u)
    for i,(a,b,w) in enumerate([(27,13,.43),(56,21,.29),(124,46,.166),(255,83,.083),(533,193,.031)]):
        cloud+=w*noise(u1,h2,a,b,i+237)
    cloud+=.088*(noise(u,h1,6,4,734)-.5)
    opacity=unit((cloud-.43)/.219)*unit((h+.002)/.035)*(1-unit((h-.48)/.71))
    cool=mix(rgb('7f4980'),rgb('353673'),unit(h*4.3))
    under=mix(cool,rgb('eb574a'),np.exp(-d*2.88)*.74)
    warm=mix(rgb('cf6f91'),rgb('ff9e40'),sunward**5)
    nearCloud=np.roll(opacity,4,axis=0)
    gleam=unit((opacity-nearCloud)*1.76+.047)*.87
    cloudColor=mix(under,warm,gleam)+gleam[:,:,None]*np.array([.16,.025,0])
    col=mix(col,cloudColor,opacity*.91*unit((d-.036)/.129))
    mat=flat(c,'Dusk','0a0a13',1,0,1,('ffb87c',1.72))
    nt=mat.node_tree
    bs=nt.nodes.get('Principled BSDF')
    tex=nt.nodes.new('ShaderNodeTexImage')
    tex.image=image(c.zone+'_Horizon',col);tex.location=(-508,75)
    nt.links.new(tex.outputs['Color'],bs.inputs['Emission Color'])
    nt.nodes.active=tex
    def sunset(u,v):
        a=(u-.5)*tau;h=(v-.5)*pi
        return 116*sin(a)*cos(h),116*sin(h),-116*cos(a)*cos(h)
    sky=c.grid(g,'SkyDome','Dusk',96,36,sunset)
    sky.visible_shadow=False;sky.visible_diffuse=False
    flat(c,'SunDisc','ffe6bb',.35,0,1,('ffdd9a',4))
    sun=c.oval(g,'Sun','SunDisc',polar(-.172,108,5.18),(2.54,2.54,2.54),28,14)
    sun.visible_shadow=False;sun.visible_diffuse=False
    sun['studioPreview']=True

def materials(c):
    wood(c);brass(c)
    for key,col in [('Coat','f2e1cb'),('White','f8eddd'),('Light','e0bd97'),('Rope','dfbe96'),('Coral','b64435'),('Cap','334759'),
            ('Ship','243a4c'),('Flash','816957'),('Foundation','6e6461'),('Brick','927866'),('Slab','837973'),('Sand','a38e72'),('Fir','af774d'),
            ('Slate','625864'),('Basalt','454553'),('Granite','817b82'),('Flint','595b68'),('Moss','697944'),('Sage','8e9958'),('Bay','496049'),('Hay','cbb46a')]:
        metal=key in ['Cap','Ship','Flash']
        flat(c,key,col,.54 if metal else .79,.25 if metal else 0)
    for key,col,strength in [('Warm','ffbd70',.83),('Beacon','ffce7a',2.684),('Cabin','ffbd76',.42)]:
        flat(c,key,col,.34,0,1,(col,strength))
    flat(c,'LampGlass','bcdce9',.14,.12,.15)
    # 室外矿物在同一套独立扫描剖面上着色，劈裂层和细砂起伏不消耗额外模型。
    rng=np.random.default_rng(8241)
    v,u=(np.indices((192,192))+.5)/192
    pores=rng.standard_normal(u.shape)
    veins=.32*np.cos(tau*5*(v+.036*np.cos(19*u+.8*np.sin(33*v))))
    pits=np.maximum(pores-1.51,0)
    h=.047*pores-.166*pits+.093*veins+.047*np.cos(82*v+2.1*np.sin(19*u))
    nm=ridge(c.zone+'_Salt',h,.79-.046*pores,0,.761)
    for key in ['Slate','Basalt','Granite','Flint','Moss','Coat','Sand','Brick','Slab','White']:
        mat=c.m[key]
        color=np.array(mat.diffuse_color[:3])
        grade=.41 if key in ['White','Coat'] else 1.21
        tex=color*(.995+grade*h[:,:,None])
        paint(mat,image(c.zone+'_'+key+'Crust',tex),nm,(.943,.917))

def island(c):
    c.collection('Reef')
    g=c.frame(None,'Island')
    rng=Random(2361)
    def top(u,v):
        a=-tau*u
        r=2.26+(radius(a)-2.26)*1.37*v
        return pos(a,r,bank(a,r))
    # 按实际潮线烘出连续苔草和深浅花岗岩。天气层负责潮水反光，不把棋盘纹理反复铺在岩壁上。
    n=768
    v,u=(np.indices((n//3,n))+.5)/np.array([n//3,n])[:,None,None]
    noise=np.zeros_like(u)
    for k in [6,12,24,48,96,192]:
        x=u*k*3;y=v*k
        table=np.random.default_rng(901+k).normal(0,1,(k,3*k))
        a=x%1;b=y%1
        a=a*a*(3-2*a);b=b*b*(3-2*b)
        i=x.astype(int);j=y.astype(int)
        left=table[j,i]*(1-a)+table[j,(i+1)%(k*3)]*a
        right=table[(j+1)%k,i]*(1-a)+table[(j+1)%k,(i+1)%(k*3)]*a
        noise+=(left*(1-b)+right*b)*(k/6)**-.407
    shore=np.array([[top(i/n,j/(n//3))[1] for i in range(n)] for j in range(n//3)])
    dark=np.clip((-2.471-shore)*1.31+.143*noise,0,1)[:,:,None]
    field=np.clip((shore+2.572)*3.19+.351*noise,0,1)[:,:,None]
    texture=rgb('847570')*(1-dark)+rgb('514e59')*dark
    texture=texture*(1-field)+rgb('748250')*field
    h=noise*.32+.08*np.sin(43*v+12*u+.53*noise)
    texture*=np.clip(1+.46*h,.45,1.56)[:,:,None]
    paint(flat(c,'Intertidal','6c7454'),image('coast_Intertidal',texture),ridge('coast_Tide',h,.83+.061*noise,0,1.155))
    ground=c.grid(g,'IslandRock','Intertidal',184,26,top)
    mod=ground.modifiers.new('Bedrock','SOLIDIFY');mod.thickness=.327
    for i in range(37):
        a=tau*i/37+.08*rng.random()
        if cos(a-LAND)>.949:continue
        d=.15+.51*rng.random();w=.22+.53*rng.random();fan=.067+.151*rng.random();depth=.64+.51*rng.random()
        face=c.frame(g,'Outcrop')
        for k in range(5):
            b=a+fan*(rng.random()-.5)
            r=3.47+(radius(b)-3.47)*(depth+rng.random()*.216)
            s=1-.146*k;y=max(SEA-.143,bank(b,r)-d*s*.33)
            rock(c,face,rng,pos(b,r,y),[w*s,d*s,w*s*.652],rng.choice(['Slate','Basalt','Granite','Flint']),a-.27+.144*sin(k*2))
    for j in range(117):
        a=tau*rng.random();r=3.21+max(.1,radius(a)-3.52)*rng.random()*.557
        if cos(a-LAND)>.955 or (r<4.09 and a>tau-1.42):continue
        y=bank(a,r)
        if y<SEA+.2:continue
        patch=c.frame(g,'SeaGrass',pos(a,r,y))
        rock(c,patch,rng,(0,-.106,0),(.429,.137,.313),rng.choice(['Moss','Sage','Bay']),a+.713,8)
        for i in range(3 if j%5==0 else 1):
            if j%5==0:rock(c,patch,rng,(.166*cos(2*i),.061,.166*sin(2*i)),(.168,.113+.093*rng.random(),.164),rng.choice(['Moss','Sage','Bay']),a+i,8)
        positions=[];fs=[]
        for i in range(10):
            b=rng.uniform(0,tau)
            dx=.21*(rng.random()-.5);dz=.21*(rng.random()-.5)
            l=rng.uniform(.104,.35);bend=rng.uniform(.068,.199)
            start=len(positions)
            for k in range(4):
                v=k/3
                for d in [-1,1]:
                    w=.023*(1.02-v)*d
                    positions.append((dx+sin(b)*bend*v**1.65+cos(b)*w,l*v-.021,dz+cos(b)*bend*v**1.65-sin(b)*w))
            fs.extend(tuple(t+start for t in f) for f in pairgrid(4,2))
        grass=c.mesh(patch,'Marram',rng.choice(['Sage','Moss','Hay']),positions,fs,smooth=True)
        grass.data.materials[0].use_backface_culling=False
    return g

def rock(c,g,rng,p,r,color,a,n=10):
    # 矿层顺共同方向形成扁长凹凸裂面。顶部和入水端都有收口，不靠半埋球冒充岩岸。
    verts=[]
    shift=rng.uniform(0,tau);tilt=rng.uniform(-.18,.23)
    strata=[(-.88,.41),(-.42,.923),(.19,1.),(.73,.722),(.96,.397)]
    for j,(h,s) in enumerate(strata):
        for i in range(n):
            b=i*tau/n+.074*sin(i+shift+2*j)
            d=s*(1+.123*sin(3*b+shift)+rng.uniform(-.094,.079))
            x=r[0]*(cos(b)*d+tilt*h)
            z=r[2]*(sin(b)*d+.092*h)
            y=r[1]*(h+(.071*sin(i*7+j)+.174*cos(2*b+shift)*s))
            verts.append((p[0]+x*cos(a)+z*sin(a),p[1]+y,p[2]+z*cos(a)-x*sin(a)))
    faces=pairgrid(5,n,False,True)+[tuple(range(n)),tuple(reversed(range(4*n,5*n)))]
    return c.mesh(g,'SplitRock',color,verts,faces,smooth=True,sharp=True)

def base(c,g):
    c.collection('PierFoundation')
    c.lathe(g,'StoneStem','Coat',(0,0,0),[(2.969,-2.811),(2.839,-2.12),(2.611,-.113)],96)
    for tag,m,y,h,lo,hi in [('Flare','White',-.102,.125,2.853,2.892),('Ring','Ship',-.208,.11,2.82,2.854),
        ('Corbel','Light',-.317,.119,2.666,2.791),('Stripe','Coral',-.524,.308,2.732,2.696),
        ('Hem','Light',-.695,.047,2.704,2.73),('Keel','Light',-1.581,.043,2.852,2.828),
        ('Stem','Foundation',-2.14,1.057,2.954,2.806)]:
        c.lathe(g,tag,m,(0,y,0),[(lo,-h*.5),(hi,h*.5)],88)
    for i in range(31):
        a=(i+.48)*tau/31
        c.arc(g,'DressedStone',['Brick','Sand','Slab'][i%3],a,a+tau/31-.002,2.856,-1.773,.31,.197,.016,n=4)
        c.arc(g,'SteppedStone',['Slab','Sand','Brick'][i%3],a+.096,a+.096+tau/31-.002,2.906,-2.095,.312,.18,.015,n=4)
    for i in range(10):
        a=(i+.47)*tau/10
        p=c.frame(g,'Scuttle',pos(a,2.748,-1.123),a,.092)
        c.lathe(p,'Cover','Ship',(0,0,0),[(.242,-.029),(.242,.026),(.222,.044)],26,'z')
        c.lathe(p,'ScuttleLight','Warm',(0,0,0),[(.178,.042),(.178,.058)],28,'z')
        c.tube(p,'Rim','Brass',ring_pts(.188,.057,29,True),.021,7,True)
        for w,h in [(.361,.021),(.022,.362)]:c.box(p,'Bar','Ship',(0,0,.067),(w,h,.022),.005)

def gallery(c,g):
    c.collection('Access')
    a=-.102;b=1.513;n=29;ro=3.704
    c.arc(g,'Gallery','Ship',pi+a,pi+b,3.216,-.193,.207,.988,.011,n=49)
    for k in range(n):
        p=a+(b-a)*k/n;q=a+(b-a)*(k+1)/n
        c.arc(g,'GalleryBoard','Oak' if k%3 else 'Honey',pi+p,pi+q-.00097,3.284,-.092,.065,.933,.004,n=3,grain='upright')
        for r in (2.925,3.624):c.oval(g,'Pin','Old',pos((p+q)/2,r,-.06),(.012,.004,.012),8,4)
    c.arc(g,'Edge','Light',pi+a,pi+b,ro,-.126,.104,.104,.006)
    c.arc(g,'Sill','Light',pi+.274,pi+.772,3.039,-.045,.048,.437,.004)
    for i in range(9):
        p=a+(b-a)*i/9;q=a+(b-a)*(i+1)/9
        rail=c.frame(g,'Railing%d'%i)
        for y,r in [(.514,.027),(.215,.0125)]:
            c.tube(rail,'SafetyRail','Brass' if y>.4 else 'Ship',section(lambda t:pos(p+t*(q-p),ro,y),5),r,8)
        for t in ([p,q] if i==8 else [p]):
            c.lathe(rail,'Picket','Ship',pos(t,ro,0),[(.034,-.082),(.024,-.013),(.021,.525)],11)
            c.oval(rail,'Finial','Brass',pos(t,ro,.533),(.036,.034,.036),10,6)
        if i==8:
            # 回折杆原本直接伸到墙内。在末块弧板锚住一根收口立柱，铜箍将两根横杆固定到立柱。
            rEnd=3.012
            post=c.frame(rail,'EndPost',pos(q-.005,rEnd,0),q)
            c.lathe(post,'Newel','Ship',(0,0,0),[(.046,-.073),(.046,-.027),(.032,-.012),(.029,.546)],14)
            c.oval(post,'EndCap','Brass',(0,.55,0),(.039,.033,.039),12,8)
            for y in [.216,.511]:
                c.tube(rail,'Closure','Ship',[pos(q,ro,y),pos(q-.005,rEnd,y)],.019)
                c.lathe(post,'RailCollar','Brass',(0,y,0),[(.034,-.026),(.039,-.022),(.039,.022),(.034,.026)],14)
        c.tube(g,'Knee','Ship',[pos(p,ro-.052,-.212),pos(p,2.675,-.915)],.053,8)
        c.tube(g,'Lintel','Ship',[pos(p,ro-.041,-.234),pos(p,2.619,-.226)],.061,8)
        if i==1:
            ring=c.frame(rail,'LifeRing',pos((p+q)/2,ro+.058,.233),(p+q)/2)
            for j in range(8):
                h=(j//2)*pi/2
                l=h-.19 if j%2==0 else h+.19
                r=h+.19 if j%2==0 else h+pi/2-.19
                c.tube(ring,'Cork','Coral' if j%2 else 'White',section(lambda t:(.184*cos(l+t*(r-l)),.184*sin(l+t*(r-l)),0),10),.0465 if j%2 else .0476,12)
            c.tube(ring,'LifeLine','Rope',section(lambda t:((.233+.019*sin(2*tau*t)**2)*cos(tau*t),(.233+.019*sin(2*tau*t)**2)*sin(tau*t),.014),48,True),.0078,6,True)
            for s in [-1,1]:c.tube(ring,'Tie','Rope',[(s*.077,.151,0),(s*.061,.281,-.061)],.008)
    step=2.056/14
    for i in range(1,15):
        p=a-.962*i/14;q=p+.962/14;y=-.062-i*step
        c.arc(g,'Stringer','Ship',pi+p,pi+q,3.324,y-.072,.116,.853,.006,n=3)
        c.arc(g,'Tread','Oak' if i%2 else 'Honey',pi+p-.003,pi+q,3.324,y-.018,.036,.888,.003,n=3,grain='upright')
        for s in (-1,1):
            r=3.324+s*.323
            c.tube(g,'Brace','Ship',[pos(p,r,y-.215),pos(q,r,y-.069)],.059,8)
            if i%4==0:c.tube(g,'Bracket','Ship',[pos(p,r,y-.199),pos(p,2.768,y-.51)],.042,7)
        if i%4==0:
            c.tube(g,'Prop','Ship',[pos(p,3.638,y-.13),pos(p,3.638,-2.482)],.046,8)
            c.lathe(g,'Foot','Slab',pos(p,3.638,0),[(.151,-2.531),(.12,-2.157)],12)
        if i%2==0:c.tube(g,'Post','Ship',[pos(p,ro,y-.06),pos(p,ro,y+.577)],.024,8)
        for h in [.287,.57]:c.tube(g,'Handrail','Brass' if h>.4 else 'Ship',[pos(p,ro,y+h),pos(q,ro,y+h+step)],.026 if h>.4 else .014,8)

def dock(c,g):
    c.collection('BoatLanding')
    p=c.frame(g,'Dock',yaw=LAND)
    deck=-2.802
    c.box(p,'Platform','Ship',(0,-2.232,3.306),(.961,.188,.782),.009)
    for j in range(4):c.box(p,'Landing','Honey',(0,-2.141,3.039+.172*j),(.957,.046,.174),.004)
    for t in [0,.51]:c.tube(p,'TurnPost','Ship',[(-.449,-2.14-.68*t,3.419+1.16*t),(-.449,-1.549-.648*t,3.419+1.16*t)],.025,8)
    for y in [-1.552,-1.833]:c.tube(p,'Turn','Ship',[(-.449,y,2.98),(-.449,y,3.419),(-.449,y-.648,4.578)],.023,8)
    for j in range(5):
        y=-2.118-j*.137
        c.box(p,'Rise','Ship',(0,y-.115,3.626+j*.214),(.922,.191,.226),.005)
        c.box(p,'Step','Honey',(0,y-.022,3.626+j*.214),(.958,.044,.219),.006,cut=2)
    for s in [-1,1]:
        c.tube(p,'Ramp','Ship',[(s*.432,-2.227,3.308),(s*.432,-2.973,4.637)],.063,8)
        c.tube(p,'EndPost','Ship',[(s*.443,-2.814,4.566),(s*.443,-2.199,4.566)],.026,8)
        c.tube(p,'Foot','Ship',[(s*.436,-2.712,4.182),(s*.436,-3.561,4.182)],.061,8)
        c.box(p,'Beam','Ship',(s*.374,deck-.134,6.435),(.094,.174,4.092),.008,axis=2)
        for k in range(5):
            z=4.566+k*.965;h=deck+.19+.091*sin(k*7)
            loc=c.frame(p,'PierEnd',(s*.559,h,z))
            c.lathe(loc,'Pile','Oak',(0,0,0),[(.069,-1.53),(.061,.016)],14)
            c.lathe(loc,'Collar','Ship',(0,0,0),[(.069,-.022),(.066,.024)],14)
            for h0 in [-.089,-.122]:c.tube(loc,'Warp','Rope',ring_pts(.066,h0,16),.0136,6,True)
            if k in [0,4]:
                c.box(loc,'BeaconFoot','Ship',(0,.042,0),(.141,.049,.137),.006)
                c.lathe(loc,'Lantern','Warm',(0,0,0),[(.047,.067),(.043,.197)],12)
                c.lathe(loc,'Roof','Ship',(0,0,0),[(.082,.193),(.018,.25)],12)
                for j in range(4):
                    x=.045*cos(pi*j/2);q=.045*sin(pi*j/2)
                    c.tube(loc,'Cage','Ship',[(x,.06,q),(x,.19,q)],.0047,5)
            if k<4 and (s<0 or k<2):
                f=deck+.11+.091*sin((k+1)*7)
                c.tube(p,'Rope','Rope',section(lambda v:(s*(.559+.018*sin(pi*v)),h-.084+(f-h+.084)*v-.113*sin(pi*v),z+.965*v),10),.013,7)
    for i in range(23):
        z=4.611+i*.171
        c.box(p,'Gangway','Oak' if i%3 else 'Honey',(.011*sin(i*8),deck-.032,z),(1.036+.038*cos(i),.065,.1714),.006,cut=2)
        for x in [-.376,.376]:c.oval(p,'Nail','Old',(x,deck+.0006,z),(.008,.003,.008),8,4)
    for z in [7.696,8.084]:c.tube(p,'Ladder','Ship',[(.496,deck,z),(.592,SEA-.2,z)],.024)
    for j in range(4):c.tube(p,'Rung','Ship',[(.515+j*.024,deck-.058-.122*j,z) for z in [7.696,8.084]],.019)
    boat=c.frame(p,'Dinghy',(1.216,SEA+.052,7.483))
    def hull(u,v,s):
        x=2*u-1
        return s*.411*(.011+max(0,1-x*x)**.78)*(.332+.668*v),-.253+.396*v+.119*x*x,.946*x*(.68+.32*v)
    for s in [-1,1]:
        for i in range(3):
            skin=c.grid(boat,'Clinker',['Ship','Coral','White'][i],30,4,lambda u,v:hull(u,(i+v)/3,s),flip=s>0)
            skin.modifiers.new('Planking','SOLIDIFY').thickness=.021
        for y in [1/3,2/3,1]:c.tube(boat,'Strake','Ship' if y==1 else 'Light',section(lambda u:hull(u,y,s),30),.027 if y==1 else .009)
        c.box(boat,'Cleat','Ship',(-.155,.232,s*.829),(.061,.055,.082),.008)
        a=8.423 if s>0 else 6.495
        def cable(t):return .558+.503*t,-2.723-.243*t-.124*sin(pi*t),a+(7.483+s*.829-a)*t
        c.tube(p,'MoorA' if s<0 else 'MoorB','Rope',section(cable,22),.0156,7)
    for x in [.001,.999]:
        c.tube(boat,'Stem','Ship',section(lambda v:hull(x,v,0),14),.019,7)
    c.grid(boat,'Keel','Fir',27,4,lambda u,v:hull(u,.019,v*2-1))
    for j in range(5):c.grid(boat,'Sole','Honey',26,2,lambda u,v:hull(u,.571,((j+v*.967)/5-.5)*1.76))
    for j in range(-1,2):c.box(boat,'Thwart','Oak',(0,.104,.431*j),(.742-.143*abs(j),.054,.162),.011,cut=2)
    c.tube(boat,'Oar','Oak',[(-.218,.153,-.573),(.23,.158,.511)],.017,9)
    c.box(boat,'Blade','Honey',(-.208,.151,-.57),(.083,.044,.26),.019,cut=2,axis=2).rotation_euler.z=.39

def build(ctx):
    c=Mold(ctx)
    materials(c)
    atmosphere(c)
    g=island(c)
    base(c,g)
    gallery(c,g)
    dock(c,g)
    lighthouse(c,pos)
    village(c,rock)
