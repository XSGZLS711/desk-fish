"""原生网格与木工工序。尺寸米制，输入为房间 Y 轴向上，在写入网格时换成 Blender 的 Z 轴向上。"""
import bpy
from math import sin, cos, pi, tau, sqrt, exp, hypot, radians, copysign
from mathutils import Vector, Matrix
from collections import Counter

def xyz(p):
    return p[0],-p[2],p[1]

def polar(a,r,h):
    return -sin(a)*r,h,-cos(a)*r

def gauss(a):
    return exp(-a*a)

def soft(x):
    t=min(1,max(0,x))
    return t*t*(3-2*t)

def section(path,n,close=False):
    pts=[]
    for i in range(n+1):
        u=i/n
        pts.append(path(u))
    return pts[:-1] if close else pts

def ring_pts(r,h,n,vertical=False):
    def p(u):
        if vertical:return r*cos(tau*u),r*sin(tau*u),h
        return r*cos(tau*u),h,r*sin(tau*u)
    return section(p,n,True)

def pairgrid(n,k,loop_i=False,loop_j=False):
    faces=[]
    for i in range(n if loop_i else n-1):
        h=(i+1)%n
        for j in range(k if loop_j else k-1):
            a=(j+1)%k
            faces.append((i*k+j,h*k+j,h*k+a,i*k+a))
    return faces

def tube_mesh(path,rad,n,closed=False,cap=True):
    pts=[Vector(v) for v in path]
    count=len(pts)
    points=[]
    across=None
    for k,p in enumerate(pts):
        prev=pts[k-1 if k or closed else 0]
        nxt=pts[(k+1)%count if closed else min(count-1,k+1)]
        d=(nxt-prev).normalized()
        if across is None:
            across=Vector((0,1,0) if abs(d.y)<.8 else (1,0,0))
        across=(across-d*across.dot(d)).normalized()
        side=across.cross(d)
        radius=rad(k/(count-1)) if callable(rad) else rad
        for j in range(n):
            a=tau*j/n
            points.append(tuple(p+radius*(across*cos(a)+side*sin(a))))
    faces=pairgrid(count,n,closed,True)
    if cap and not closed:
        faces.extend([tuple(range(n)),tuple(reversed(range(len(points)-n,len(points))))])
    return points,faces

class Mold:
    def __init__(self,ctx):
        self.zone=ctx.zone
        self.root=ctx.root
        self.col=ctx.collection
        self.ctx=ctx
        self.m={}
        self.names=Counter()
        self.records=Counter()
    def name(self,label):
        self.names[label]+=1
        suffix='' if self.names[label]==1 else '_%03d'%self.names[label]
        return self.zone+'_'+label+suffix
    def collection(self,label):
        c=bpy.data.collections.new(self.name(label))
        self.ctx.collection.children.link(c)
        self.col=c
        return c
    def mount(self,name,data,parent,center):
        ob=bpy.data.objects.new(name,data)
        self.col.objects.link(ob)
        ob.parent=parent if parent is not None else self.root
        ob.location=xyz(center)
        if data is None:ob.empty_display_size=.025
        return ob
    def frame(self,parent,label,p=(0,0,0),yaw=0,tilt=0,roll=0):
        ob=self.mount(self.name(label),None,parent,p)
        ob.rotation_euler=(Matrix.Rotation(yaw,3,'Z')@Matrix.Rotation(tilt,3,'X')@Matrix.Rotation(-roll,3,'Y')).to_euler()
        return ob
    def face(self,parent,label,a,r,h=0):
        return self.frame(parent,label,polar(a,r,h),a)
    def mesh(self,parent,label,mat,points,faces,uv=None,smooth=False,flip=False,bevel=0,cut=1,axis=0,center=None,shift=0,sharp=False):
        name=self.name(label)
        if center is None:
            dims=list(zip(*points))
            center=[(min(c)+max(c))/2 for c in dims]
        cx,cy,cz=center
        data=bpy.data.meshes.new(name)
        data.from_pydata([(x-cx,cz-z,y-cy) for x,y,z in points],[],[tuple(reversed(f)) for f in faces] if flip else faces)
        data.update()
        mesh=self.mount(name,data,parent,center)
        material=self.m[mat] if isinstance(mat,str) else mat
        data.materials.append(material)
        layer=data.uv_layers.new(name='UVMap')
        if uv is not None:
            arr=[v for l in data.loops for v in uv[l.vertex_index]]
        else:
            arr=[]
            offset=(len(self.names)*.117+self.names[label]*.213+shift)%1
            # 同一件木料只顺一个主轴取纹，端面单独展开。金属与石材用较小取样尺度。
            du,dv=material.get('repeat',(1.15,.58))
            for poly in data.polygons:
                x,z,y=map(abs,poly.normal)
                idx=0 if x>max(z,y) else 1 if y>z else 2
                u=(axis+1)%3 if idx==axis else axis
                v=3-u-idx
                for j in poly.vertices:
                    p=points[j]
                    arr.extend((offset+p[u]/du,.31*offset+p[v]/dv))
        layer.data.foreach_set('uv',arr)
        if smooth:
            for f in data.polygons:f.use_smooth=True
            if sharp:data.set_sharp_from_angle(angle=.65)
        if bevel>0:
            b=mesh.modifiers.new('EdgeEase','BEVEL')
            b.width=bevel
            b.segments=cut
            b.limit_method='ANGLE'
            b.angle_limit=.48
            b.harden_normals=True
            b.use_clamp_overlap=True
        self.records[mat]+=1
        return mesh
    def grid(self,parent,label,mat,n,k,p,uv=None,**kw):
        pos=[];tex=[]
        for i in range(n+1):
            for j in range(k+1):
                a,b=i/n,j/k
                pos.append(p(a,b))
                tex.append(uv(a,b) if uv else (a,b))
        return self.mesh(parent,label,mat,pos,pairgrid(n+1,k+1),tex,smooth=True,**kw)
    def box(self,parent,label,mat,p,d,r=0,**kw):
        l,b,h=[x*.5 for x in d]
        points=[(p[0]+x,p[1]+y,p[2]+z) for z in (-h,h) for x,y in ((-l,-b),(l,-b),(l,b),(-l,b))]
        faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        return self.mesh(parent,label,mat,points,faces,bevel=r,**kw)
    def arc(self,parent,label,mat,a,b,r,h,w,d,e=0,n=None,grain='rim',smooth=True,**kw):
        # 按弯木长度、径深和高度制板。a、b 为从窗心向左的角度。
        n=n or max(2,int(abs(b-a)*34+.5))
        points=[];uv=[]
        shift=(len(self.names)*.204+self.names[label]*.19)%1
        du,dv=self.m[mat].get('repeat',(1.15,.58))
        for i in range(n+1):
            t=a+(b-a)*i/n
            for j,(u,v) in enumerate(((-1,-1),(-1,1),(1,1),(1,-1))):
                points.append(polar(t,r+u*d*.5,h+v*w*.5))
                x=(t-a)*r
                y=v*w*.5+u*d*.25
                if grain=='upright':x,y=y,x
                uv.append((shift+x/du,shift*.913+y/dv))
        faces=pairgrid(n+1,4,False,True)
        faces.extend([(0,1,2,3),tuple(reversed(range(4*n,4*n+4)))])
        # 圆周方向切向量为 -X，正面法线指向室内 +Z。
        return self.mesh(parent,label,mat,points,faces,uv=uv,smooth=smooth,flip=True,bevel=e,sharp=True,**kw)
    def lathe(self,parent,label,mat,p,profile,n=16,axis='y',**kw):
        # 底口到顶口的半径、高度剖面，末端封口。axis=z 朝观察者，axis=x 朝右。
        points=[];uv=[]
        du,dv=self.m[mat].get('repeat',(.12,.12))
        for r,h in profile:
            for j in range(n):
                a=tau*j/n
                x,z=r*cos(a),r*sin(a)
                v=(x,h,z) if axis=='y' else ((x,-z,h) if axis=='z' else (h,-x,z))
                points.append(tuple(q+t for q,t in zip(p,v)))
                uv.append((j/n*r*tau/du,h/dv))
        faces=pairgrid(len(profile),n,False,True)
        faces.extend([tuple(range(n)),tuple(reversed(range(len(points)-n,len(points))))])
        return self.mesh(parent,label,mat,points,faces,uv,smooth=True,sharp=True,**kw)
    def oval(self,parent,label,mat,p,r,n=12,k=7,**kw):
        x,y,z=p
        w,h,d=r
        path=[((x+w*cos(a)*sin(b)),y-h*cos(b),z+d*sin(a)*sin(b)) for b in [pi*i/k for i in range(1,k)] for a in [tau*j/n for j in range(n)]]
        faces=pairgrid(k-1,n,False,True)
        end=len(path)
        path.extend(((x,y-h,z),(x,y+h,z)))
        for j in range(n):
            a,b=j,(j+1)%n
            faces.extend(((a,b,end),(end-n+b,end-n+a,end+1)))
        return self.mesh(parent,label,mat,path,faces,smooth=True,**kw)
    def tube(self,parent,label,mat,pts,r,n=6,closed=False,**kw):
        pos,f=tube_mesh(pts,r,n,closed)
        return self.mesh(parent,label,mat,pos,f,smooth=True,**kw)
    def cord(self,parent,label,mat,strands,r,n=5,**kw):
        # 一束绳带用一个可编辑对象，每根独立连通，支持 Blender 直接按相连元素选择。
        points=[];faces=[]
        for path in strands:
            ps,fs=tube_mesh(path,r,n,False)
            base=len(points)
            points.extend(ps)
            faces.extend(tuple(x+base for x in f) for f in fs)
        return self.mesh(parent,label,mat,points,faces,smooth=True,**kw)
