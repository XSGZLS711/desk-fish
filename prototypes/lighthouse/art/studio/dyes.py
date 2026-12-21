"""烘成可装进同一 GLB 的本地材质。木纹由年轮剖面合成，织物按经纬交叠计算高度与表面散射。"""
import bpy
import numpy as np
from math import tau

def linear(x):
    x=np.array(x,dtype=np.float32)/255
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)

def rgb(text):
    return tuple(linear(list(bytes.fromhex(text))))

def image(name,pixels,raw=False):
    height,width=pixels.shape[:2]
    img=bpy.data.images.new(name,width=width,height=height,alpha=False)
    # Blender 5.2 的 8 位自建图像按通道原值打包。先把线性漫反射按 sRGB 编码一次，
    # 保证 glTF 的 baseColor PNG 可直接被标准读取器解码。法线和 ORM 始终保留线性值。
    img.colorspace_settings.name='Non-Color' if raw else 'sRGB'
    if not raw:
        pixels=np.clip(pixels,0,1)
        pixels=np.where(pixels<=.0031308,pixels*12.92,1.055*pixels**(1/2.4)-.055)
    buf=np.empty((height,width,4),dtype=np.float32)
    buf[:,:,:3]=np.clip(pixels,0,1)
    buf[:,:,3]=1
    img.pixels.foreach_set(buf.ravel())
    img.update()
    img.file_format='PNG'
    img.pack()
    return img

def ridge(prefix,h,rough,metal,strength=1):
    dx=(np.roll(h,1,1)-np.roll(h,-1,1))*strength
    dy=(np.roll(h,1,0)-np.roll(h,-1,0))*strength
    norm=np.stack((dx,dy,np.ones_like(dx)),axis=-1)
    norm/=np.linalg.norm(norm,axis=-1,keepdims=True)
    orm=np.ones_like(norm)
    orm[:,:,1]=np.clip(rough,.15,.99)
    orm[:,:,2]=metal
    return image(prefix+'Normal',.5+.5*norm,True),image(prefix+'Polish',orm,True)

def flat(c,name,tint,rough=.6,metal=0,alpha=1,glow=None):
    m=bpy.data.materials.new(c.zone+'_'+name)
    m.use_nodes=True
    m.use_backface_culling=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    color=rgb(tint)
    m.diffuse_color=(*color,alpha)
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    if alpha<1:
        bs.inputs['Alpha'].default_value=alpha
        m.surface_render_method='BLENDED'
    if glow:
        bs.inputs['Emission Color'].default_value=(*rgb(glow[0]),1)
        bs.inputs['Emission Strength'].default_value=glow[1]
    c.m[name]=m
    return m

def paint(m,albedo,nmap=None,repeat=(1,1),nap=0):
    m['repeat']=repeat
    tree=m.node_tree
    n=tree.nodes
    bs=n.get('Principled BSDF')
    def node(kind,x,y):
        a=n.new('ShaderNode'+kind);a.location=(x,y)
        return a
    def swatch(img,kind,x,y):
        t=node('TexImage',x,y);t.image=img;t.label=kind
        return t.outputs['Color']
    link=tree.links.new
    link(swatch(albedo,'Pigment',-640,320),bs.inputs['Base Color'])
    if nmap is not None:
        nm=node('NormalMap',-360,-570)
        link(swatch(nmap[0],'Grain',-730,-530),nm.inputs['Color'])
        link(nm.outputs['Normal'],bs.inputs['Normal'])
        sep=node('SeparateColor',-360,-100)
        link(swatch(nmap[1],'Roughness and Metal',-730,-100),sep.inputs[0])
        link(sep.outputs[1],bs.inputs['Roughness'])
        link(sep.outputs[2],bs.inputs['Metallic'])
    # 让 .blend 的实体纹理视图默认取色料，避免误显示压纹法线或粗糙度通道。
    n.active=bs.inputs['Base Color'].links[0].from_node
    if nap:
        bs.inputs['Sheen Weight'].default_value=nap
        bs.inputs['Sheen Roughness'].default_value=.68
        bs.inputs['Sheen Tint'].default_value=(.77,.67,.58,1)
    return m

def loom(c):
    n=320
    y,x=(np.indices((n,n))+.5)/n
    rng=np.random.default_rng(52)
    lint=rng.normal(0,1,(n,n))
    # 一个周期两条海军蓝水手纹，32 股线，间隔约 3.9 mm。反向纱束在横截面交错。
    u=x*32+.067*np.sin(tau*(3*y+2*x))+.027*np.sin(tau*12*y)
    v=y*32+.062*np.cos(tau*(4*x+y))+.06*np.cos(tau*5*x)
    a=np.abs(np.sin(np.pi*u))**.54
    b=np.abs(np.sin(np.pi*v))**.54
    t=np.clip(.5+2.1*np.sin(np.pi*u)*np.sin(np.pi*v),0,1)
    yarn=np.cos(tau*(2*u-1.125*v))*t+np.sin(tau*(2*v+1.19*u))*(1-t)
    top=(a*t+b*(1-t))*(.51+.49*a*b)+.078*yarn+.04*lint
    normal=ridge(c.zone+'_Loom',top,.934-.104*top+.04*lint,0,.52)
    bands=(u/16)%1
    strip=((bands>.056)&(bands<.45))|((bands>.49)&(bands<.52))|((bands>.958)&(bands<.98))
    tufts=rng.standard_normal((32,32))[np.floor(y*32).astype(int),np.floor(x*32).astype(int)]
    texture=(.731+.36*top+.039*tufts+.074*lint+.059*yarn)
    for name,tint in [('Indigo','425690'),('Stripe','f0d3a1'),('Blue','354577')]:
        dye=np.array(rgb(tint))
        if name=='Stripe':
            dye=np.where(strip[:,:,None],rgb('4d6190'),dye)
            dye=np.where(((bands>.752)&(bands<.77))[:,:,None],rgb('bf8966'),dye)
        fleck=(np.maximum(lint-1.53,0)*.073)[:,:,None]
        pixels=texture[:,:,None]**1.65*dye+fleck
        paint(flat(c,name,tint),image(c.zone+'_'+name+'Yarn',pixels),normal,(.135,.135),.135)
    for name,tint in [('Piping','839aca'),('Twist','dcb686'),('Thread','e3c291'),('DarkCord','293662')]:
        flat(c,name,tint,.88)

def wood(c):
    n=384
    y,x=(np.indices((n,n))+.5)/n
    rnd=np.random.default_rng(184)
    # 穿过两节疤的切向锯面。纹理围绕疤眼偏转，孔隙沿纤维延伸。
    v=y+.009*np.sin(tau*(x+2*y))+.004*np.sin(tau*(3*y-2*x))+.002*np.sin(tau*(10*y+3*x))
    eye=np.zeros_like(v)
    for cx,cy,s in [(.29,.635,1),(.78,.226,.58)]:
        u=(x-cx)/(.082*s);w=(v-cy)/(.058*s)
        k=np.sqrt(u*u+w*w)
        v+=.019*w*np.exp(-k*k*.39)
        eye+=np.exp(-k*k*4)*.81+.31*np.exp(-k*k)*np.sin(k*21)
    grain=v*64+.66*np.sin(17*v+2*np.sin(x*tau))+.23*np.sin(tau*(v*22+x))
    streak=(.5+.5*np.cos(tau*grain))**6
    fiber=np.sin(tau*(179*v+2*x))
    dust=rnd.standard_normal((n,n))
    pores=np.maximum(0,rnd.standard_normal((n,48)).repeat(8,axis=1)-1.52)
    pores*=.75+.25*fiber
    fl=1-.18*streak+.093*np.sin(tau*12*v)+.06*fiber-.69*eye+.034*dust-.23*pores
    fl=np.clip(fl,.16,1.66)
    # 色料与年轮共享同一批压痕法线和清漆粗糙度，袖口接触处另嵌磨边料。
    ht=fl*.42-.092*pores
    normal=ridge(c.zone+'_Sawn',ht,.448+.14*(1-fl)+.082*pores+.034*dust,0,.64)
    for name,tint in [('Oak','ad6a42'),('Honey','c98651'),('Walnut','7b442a'),('Marine','3d4667')]:
        pic=image(c.zone+'_'+name+'Cut',np.clip(fl[:,:,None]**1.25*rgb(tint),0,1))
        paint(flat(c,name,tint),pic,normal,(.782,.401))
    flat(c,'Join','301b16',.79)
    flat(c,'Seal','212232',.71)
    flat(c,'Fresh','c88c54',.48)

def brass(c):
    n=192
    y,x=(np.indices((n,n))+.5)/n
    noise=np.random.default_rng(72).standard_normal((n,n))
    scratches=np.maximum(noise[:,::6].repeat(6,axis=1)-1.4,0)
    patina=np.clip(.27*np.sin(tau*(7*x-3*y))+.24*np.cos(tau*13*y)+.135*noise,0,1)
    tint=np.array(rgb('db9953'))[None,None,:]*(.93-.31*patina+.082*noise-.17*scratches)[:,:,None]
    tint+=np.array(rgb('37695e'))[None,None,:]*(patina**3)[:,:,None]
    nm=ridge(c.zone+'_Bronze',.02*noise-.081*scratches,.241+.25*patina+.031*noise+.21*scratches,.779,.92)
    paint(flat(c,'Brass','d39351'),image(c.zone+'_Patina',tint),nm,(.151,.102))
    flat(c,'Old','805237',.448,.73)
    flat(c,'Gold','f5be74',.213,.778)
    flat(c,'Iron','3b2723',.379,.61)
    flat(c,'Glass','bad6e3',.087,.15,.061)
