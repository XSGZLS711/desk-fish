"""本机灯塔软装工坊。真实尺寸裁片、带局部原点的五金件、可编辑拓扑及内置织物材质。"""
from math import cos, sin, pi, tau, hypot, sqrt, exp
from mathutils import Vector, Euler, Matrix
import bpy

def clamp(x, lo=0., hi=1.):
    return max(lo,min(hi,x))

def ease(x):
    x=clamp(x)
    return x*x*(3-2*x)

def rgb(hexcolor):
    def linear(v):
        s=v/255.
        return s/12.92 if s<.04045 else ((s+.055)/1.055)**2.4
    return tuple(linear((hexcolor >> i)&255) for i in (16,8,0))

def curve(path,t):
    # Catmull–Rom，端点取切线外推，防止尖端两重采样。
    k=len(path)-1
    i=min(k-1,int(t*k))
    t=t*k-i
    a,b=Vector(path[i]),Vector(path[i+1])
    prev=Vector(path[i-1]) if i else 2*a-b
    after=Vector(path[i+2]) if i+2<len(path) else 2*b-a
    return a+(b-a)*ease(t)+.5*t*(1-t)*((b-prev)*(1-t)-(after-a)*t)

class Atelier:
    def __init__(self,ctx):
        self.ctx=ctx
        self.root=ctx.root
        self.zone=ctx.zone
        self.pal={}
        self.cols={}
        self.assets={}
        self.section('Textiles')

    def full(self,name):
        return self.zone+'_'+name

    def section(self,name):
        if name not in self.cols:
            col=bpy.data.collections.new(self.full(name))
            self.ctx.collection.children.link(col)
            self.cols[name]=col
        self.col=self.cols[name]

    def node(self,name,parent=None,p=(0,0,0),yaw=0,data=None):
        node=bpy.data.objects.new(self.full(name),data)
        self.col.objects.link(node)
        node.parent=parent or self.root
        node.location=self.ctx.xyz(*p)
        node.rotation_euler[2]=yaw
        if data is None:
            node.empty_display_size=.033
            node.empty_display_type='PLAIN_AXES'
        return node

    def fabric(self,weave):
        # 交错棉纱和环形纬线的切线空间法线贴图。每类在本区复用一份，不依赖磁盘纹理。
        if weave in self.assets:return self.assets[weave]
        import numpy as np
        n=256
        y,x=np.mgrid[0:n,0:n]*tau/n
        rng=np.random.default_rng(381)
        a,b=18*x,24*y
        if weave=='velour':
            cloud=np.zeros((n,n))
            for f in [3,7,11,23,39]:
                cloud+=np.sin(f*x+np.sin(f*y)*1.6)*.036
            pile=cloud+rng.normal(0,.094,(n,n))+.048*np.cos(14*x+np.sin(11*y))
        elif weave=='wood':
            swirl=2.4*np.sin(y+np.sin(x))+.72*np.sin(2*x+np.cos(y)*.62)
            pile=.16*np.cos(13*y+swirl*3)+.054*np.sin(48*y+swirl*8)+rng.normal(0,.032,(n,n))
        elif weave=='knit':
            loop=2.5*np.cos(17*x)
            pile=.24*np.cos(17*x)+.32*np.sin(24*y+loop)+rng.normal(0,.052,(n,n))
        else:
            pile=.29*np.cos(a)*np.sin(b)+.10*np.sin(2*a)+.08*np.sin(2*b)+rng.normal(0,.049,(n,n))
        dx=np.roll(pile,-1,axis=1)-np.roll(pile,1,axis=1)
        dy=np.roll(pile,-1,axis=0)-np.roll(pile,1,axis=0)
        norm=np.stack((-dx,-dy,np.ones_like(dx)),axis=2)
        norm=.5+.5*norm/np.linalg.norm(norm,axis=2,keepdims=True)
        im=bpy.data.images.new(self.full('Weave_'+weave),width=n,height=n,alpha=False)
        im.colorspace_settings.name='Non-Color'
        im.pixels.foreach_set(np.dstack([norm,np.ones_like(dx)]).astype('f').ravel())
        im.update()
        im.pack()
        self.assets[weave]=im
        return im

    def flannel(self,color):
        # 短绒颜色随纱线绞向微变，低分辨率也能保留棉毡质感。
        import numpy as np
        n=256
        rng=np.random.default_rng(9387)
        y,x=np.mgrid[0:n,0:n]*tau/n
        grain=rng.normal(0,.161,(n,n))+.048*np.sin(11*x+np.sin(9*y)*4)+.024*np.cos(26*y)
        grain+=.06*np.roll(grain,1,axis=1)+.13*np.roll(grain,-1,axis=0)
        arr=np.ones((n,n,4),dtype='f')
        arr[:,:,:3]=np.clip(np.array(rgb(color))*(1+grain[:,:,None]),0,1)
        arr[:,:,:3]=np.where(arr[:,:,:3]<=.0031308,12.92*arr[:,:,:3],1.055*arr[:,:,:3]**(1/2.4)-.055)
        im=bpy.data.images.new(self.full('Fluff_'+str(color)),width=n,height=n,alpha=False)
        im.pixels.foreach_set(arr.ravel())
        im.update()
        im.pack()
        return im

    def mat(self,name,color,rough=.83,metal=0.,weave=None,depth=.51):
        if name in self.pal:return self.pal[name]
        m=bpy.data.materials.new(self.full(name))
        m.diffuse_color=(*rgb(color),1.)
        m.roughness=rough
        m.metallic=metal
        m.use_nodes=True
        tree=m.node_tree
        shader=next(o for o in tree.nodes if o.type=='BSDF_PRINCIPLED')
        shader.inputs['Base Color'].default_value=m.diffuse_color
        shader.inputs['Roughness'].default_value=rough
        shader.inputs['Metallic'].default_value=metal
        if weave:
            image=tree.nodes.new('ShaderNodeTexImage')
            image.image=self.fabric(weave)
            image.location=(-680,-120)
            surface=tree.nodes.new('ShaderNodeNormalMap')
            surface.location=(-340,-140)
            surface.inputs['Strength'].default_value=depth
            tree.links.new(image.outputs['Color'],surface.inputs['Color'])
            tree.links.new(surface.outputs['Normal'],shader.inputs['Normal'])
            if weave=='velour' and name in {'Denim','Fin'}:
                swatch=tree.nodes.new('ShaderNodeTexImage')
                swatch.image=self.flannel(color)
                swatch.location=(-480,300)
                tree.links.new(swatch.outputs['Color'],shader.inputs['Base Color'])
            if weave!='wood':
                shader.inputs['Sheen Weight'].default_value=.12 if weave=='velour' else .065
                shader.inputs['Sheen Tint'].default_value=(.13,.15,.225,1.)
                shader.inputs['Sheen Roughness'].default_value=.75
        self.pal[name]=m
        return m

    def mesh(self,name,parent,material,verts,faces,uv=None,loc=(0,0,0),smooth=True):
        mesh=bpy.data.meshes.new(self.full(name))
        mesh.from_pydata([self.ctx.xyz(*v) for v in verts],[],faces)
        mesh.materials.append(material)
        if uv is not None:
            texture=mesh.uv_layers.new(name='UVMap')
            texture.data.foreach_set('uv',[x for poly in uv for coord in poly for x in coord])
        if smooth:
            mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
        mesh.update()
        obj=self.node(name,parent,loc,data=mesh)
        return obj

    def panel(self,name,parent,material,nu,nv,point,tiles=(1,1),cyclic=True,reverse=False,cap=False):
        # U 环向闭合，UV 在背面独立断开，V 两端允许缩到单独极点。
        width=nu if cyclic else nu+1
        verts=[];faces=[];uv=[];rows=[]
        for j in range(nv+1):
            v=j/nv
            test=point(0,v)
            pole=cyclic and j in (0,nv) and (Vector(point(.51,v))-Vector(test)).length<1e-7
            if pole:
                rows.append([len(verts)]*nu)
                verts.append(test)
            else:
                rows.append(list(range(len(verts),len(verts)+width)))
                verts.extend(point(i/nu,v) for i in range(width))
        def coord(i,j):return (tiles[0]*i/nu,tiles[1]*j/nv)
        def add(ids,tex):
            if reverse:
                ids=list(reversed(ids));tex=list(reversed(tex))
            faces.append(ids);uv.append(tex)
        for j in range(nv):
            for i in range(nu):
                r=(i+1)%width
                ids=[rows[j][i],rows[j][r],rows[j+1][r],rows[j+1][i]]
                tex=[coord(i,j),coord(i+1,j),coord(i+1,j+1),coord(i,j+1)]
                if ids[0]==ids[1]:
                    ids=ids[1:];tex=tex[1:]
                if ids[-1]==ids[-2]:
                    ids=ids[:-1];tex=tex[:-1]
                add(ids,tex)
        if cyclic and cap:
            for j in (0,nv):
                if rows[j][0]==rows[j][1]:continue
                indexes=list(range(nu)) if j else list(reversed(range(nu)))
                add([rows[j][k] for k in indexes],[(.5+.5*cos(k*tau/nu),.5+.5*sin(k*tau/nu)) for k in indexes])
        return self.mesh(name,parent,material,verts,faces,uv)

    def ball(self,name,parent,material,p,r,n=20,tiles=(2,1)):
        def point(u,v):
            a=tau*u;b=(.5-v)*pi
            return r[0]*cos(a)*cos(b),r[1]*sin(b),r[2]*sin(a)*cos(b)
        obj=self.panel(name,parent,material,n,max(6,n//2),point,tiles)
        obj.location=self.ctx.xyz(*p)
        return obj

    def piping(self,name,parent,material,paths,r=.0014,sides=6,caps=True):
        # 每根绳的断面随曲线平行移动，整组缝线在 Blender 内仍是独立可选的对象。
        verts=[];faces=[];uv=[]
        for points in paths:
            line=[Vector(p) for p in points]
            n=len(line)
            if n<2:continue
            base=len(verts)
            along=0
            for i,p in enumerate(line):
                tangent=(line[min(i+1,n-1)]-line[max(i-1,0)]).normalized()
                if i:
                    x=last.rotation_difference(tangent)@x
                    along+=(p-line[i-1]).length
                else:
                    x=tangent.orthogonal().normalized()
                z=tangent.cross(x).normalized()
                last=tangent
                radius=r(i/(n-1)) if callable(r) else r
                verts.extend(p+radius*(x*cos(tau*h/sides)+z*sin(tau*h/sides)) for h in range(sides))
                if i:
                    for h in range(sides):
                        a=base+sides*(i-1)+h;b=base+sides*(i-1)+(h+1)%sides
                        faces.append((a,b,b+sides,a+sides))
                        uv.append(((h/sides,t),((h+1)/sides,t),((h+1)/sides,along*23),(h/sides,along*23)))
                t=along*23
            if caps:
                for row in [0,n-1]:
                    turn=range(sides) if row else reversed(range(sides))
                    ids=list(turn)
                    faces.append([base+row*sides+h for h in ids])
                    uv.append([(.5+.5*sin(h*tau/sides),.5+.5*cos(h*tau/sides)) for h in ids])
        return self.mesh(name,parent,material,verts,faces,uv)

    def rope(self,name,parent,material,path,r=.0016,n=20,sides=6):
        points=[path(i/n) if callable(path) else curve(path,i/n) for i in range(n+1)]
        return self.piping(name,parent,material,[points],r,sides)
