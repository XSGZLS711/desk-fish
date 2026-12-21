"""灯塔卧铺的本地木工与织物。子件保持单件原点和支承平面，板材的倒角在母场景中可调。"""
from textile import Atelier, rgb
from math import tau,sin,cos,pi
import bpy

def shader(m):
    return next(o for o in m.node_tree.nodes if o.type=='BSDF_PRINCIPLED')

def swatch(m,image):
    # 为染色木皮保留图片与底色，使用 glTF 可直接读取的 Multiply 组合。
    tree=m.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image
    tex.location=(-690,295)
    bsdf=shader(m)
    tint=tuple(bsdf.inputs['Base Color'].default_value)
    if min(tint[:3])<.999:
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1.
        mix.inputs[2].default_value=tint
        mix.location=(-310,295)
        tree.links.new(tex.outputs['Color'],mix.inputs[1])
        tree.links.new(mix.outputs[0],bsdf.inputs['Base Color'])
    else:tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])

def check(w):
    # 两色纱线逐排交错。织纹和缎纹压条在 UV 断缝上都能连续衔接。
    import numpy as np
    n=512
    y,x=np.mgrid[0:n,0:n]/n
    def tape(t):
        j=(t*8)%1
        line=np.exp(-((j-.487)/.021)**2)+np.exp(-((j-.015)/.018)**2)
        return np.where(j<.5,.92,.18)-.063*line
    rng=np.random.default_rng(902)
    a,b=tape(x),tape(y)
    thread=np.sin(111*x*tau)*np.cos(144*y*tau)
    t=.5*(a+b)+.089*thread*(a-b)
    lo=np.array(rgb(0x263d78));hi=np.array(rgb(0xd8dbeb))
    tone=(lo+(hi-lo)*t[:,:,None]**2.47)
    tone*=(1+.11*thread+rng.normal(0,.073,(n,n)))[:,:,None]
    arr=np.ones((n,n,4),dtype='f')
    arr[:,:,:3]=np.clip(tone,0,1)
    arr[:,:,:3]=np.where(arr[:,:,:3]<=.0031308,12.92*arr[:,:,:3],1.055*arr[:,:,:3]**(1/2.4)-.055)
    im=bpy.data.images.new(w.full('Double_Gingham'),width=n,height=n,alpha=False)
    im.pixels.foreach_set(arr.ravel())
    im.update();im.pack()
    return im

class Berth(Atelier):
    def __init__(self,ctx):
        super().__init__(ctx)
        # 与窗柜共用木作调色和年轮，床组保有独立分件及节点编辑权。
        from importlib import util
        spec=util.spec_from_file_location('_berth_dyes',str(ctx.base/'art'/'studio'/'dyes.py'))
        dyes=util.module_from_spec(spec)
        spec.loader.exec_module(dyes)
        self.m={}
        dyes.wood(self)
        self.wood,self.dark,self.lip,self.lining=[self.m[k] for k in ('Oak','Walnut','Honey','Marine')]
        for m in self.m.values():m.use_backface_culling=False
        self.copper=self.mat('Burnished',0xa85e32,.4,.83)
        self.brass=self.mat('Champagne',0xe9a75f,.29,.92)
        self.iron=self.mat('Antique',0x5a342b,.535,.74)
        self.cord=self.mat('Rope',0xd8aa73,.794,0,'knit',.58)
        self.ivory=self.mat('Ivory',0xffeed5,.858,0,'canvas',.44)
        self.knot=self.mat('Cable',0xe4c9a4,.9,0,'knit',.72)
        self.ink=self.mat('Indigo',0x243267,.847,0,'velour',.78)
        self.braid=self.mat('Reef',0x4c69a8,.81,0,'knit',.6)
        self.sheet=self.mat('Cotton',0xffffff,.874,0,'canvas',.59)
        swatch(self.sheet,check(self))
    def picture(self,name):
        img=bpy.data.images.load(str(self.ctx.base/'art'/(name+'.jpg')),check_existing=True)
        if not img.packed_file:img.pack()
        return img

    def board(self,name,parent,m,p,size,edge=.004,axis=0):
        x,y,z=[s*.5 for s in size]
        verts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
        faces=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(2,3,7,6),(0,4,7,3),(1,2,6,5)]
        uv=[]
        for f in faces:
            axes=[k for k in range(3) if any(verts[j][k]!=verts[f[0]][k] for j in f)]
            if axis in axes:axes.sort(key=lambda k:k!=axis)
            u,v=axes
            uv.append([(p[u]+verts[j][u],p[v]+verts[j][v]) for j in f])
        obj=self.mesh(name,parent,m,verts,faces,uv,p,False)
        if edge>0:
            bevel=obj.modifiers.new('打磨边','BEVEL')
            bevel.width=min(edge,.46*min(size));bevel.segments=3 if edge>.005 else 2
            bevel.limit_method='ANGLE'
            bevel.harden_normals=True
        return obj

    def lathe(self,name,parent,m,p,profile,n=32,axis=1,cap=True):
        # 从左至右（或从下至上）的车床截面。角度方向取正切，旋转轴分别为局部 X Y Z。
        def point(u,v):
            r,h=profile[round(v*(len(profile)-1))]
            x=r*cos(u*tau);z=r*sin(u*tau)
            return ((h,x,-z),(x,h,z),(x,-z,h))[axis]
        obj=self.panel(name,parent,m,n,len(profile)-1,point,(2,1),reverse=True,cap=cap)
        obj.location=self.ctx.xyz(*p)
        return obj

    def disc(self,name,parent,m,p,r,h,axis=1,n=28):
        d=min(r*.22,h*.274,.004)
        return self.lathe(name,parent,m,p,[(r-d,-h/2),(r,d-h/2),(r,h/2-d),(r-d,h/2)],n,axis)
