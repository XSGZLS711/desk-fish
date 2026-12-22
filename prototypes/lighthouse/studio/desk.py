"""工作台原生零件。Blender 内直接以米绘制，使用可修改的曲线、剖面和倒角。"""
import math, random
from math import sin,cos,pi,sqrt
from mathutils import Quaternion,Vector
import bpy
TAU=2*pi
def linear(col):
    def f(v):
        c=v/255
        return c/12.92 if c<.04045 else ((c+.055)/1.055)**2.4
    return (*[f(col>>i &255) for i in (16,8,0)],1)
from craft import Craft
class Bench(Craft):
    def __init__(self,ctx):
        self.ctx=ctx
        self.mat={}
        self.indices={}
        self.rng=random.Random(624)
        for row in [
          ('Brass',0xd29d50,.296,.84),('Gilt',0xf8c473,.247,.89),('Bronze',0x75482d,.4,.73),
          ('Glaze',0x304f80,.208,.082),('Abyss',0x18152c,.76,.04),('Lead',0x222336,.43,.39),
          ('Basswood',0xdca96e,.66,.022),('Vermilion',0xca572c,.36,.051),('Rubber',0x446ca2,.68,.0),
          ('Coral',0xf0975c,.36,.084),('Ivory',0xffedd0,.37,.015)]:
            self.material(*row)
    def material(self,name,col,rough,metal=0):
        m=bpy.data.materials.new('desk_'+name)
        m.use_nodes=True
        m.diffuse_color=linear(col)
        bs=m.node_tree.nodes.get('Principled BSDF')
        for k,v in [('Base Color',linear(col)),('Metallic',metal),('Roughness',rough)]:bs.inputs[k].default_value=v
        self.mat[name]=m
        return m
    def label(self,name):
        count=self.indices.get(name,0)
        self.indices[name]=count+1
        return 'desk_'+name+('_%03d'%count if count else '')
    def obj(self,parent,name,data=None,p=(0,0,0)):
        o=bpy.data.objects.new(self.label(name),data)
        getattr(self,'group',self.ctx.collection).objects.link(o)
        o.parent=parent;o.location=p
        if data is None:o.empty_display_size=.03
        return o
    def mesh(self,parent,name,mat,vertices,faces,p=(0,0,0),uvs=None,smooth=False):
        data=bpy.data.meshes.new('desk_'+name)
        data.from_pydata(vertices,[],faces);data.update()
        data.materials.append(self.mat[mat])
        if uvs:
            uv=data.uv_layers.new(name='Surface')
            for loop in data.loops:uv.data[loop.index].uv=uvs[loop.vertex_index]
        if smooth:
            for poly in data.polygons:poly.use_smooth=True
        return self.obj(parent,name,data,p)
    def lathe(self,parent,name,mat,rings,p=(0,0,0),n=36,smooth=True):
        # 半径和高度按剖面排列，允许中空器皿，中心处三角封盖。
        verts=[];faces=[];ids=[];uv=[]
        length=0
        for i,(r,z) in enumerate(rings):
            if i:length+=math.dist(rings[i-1],rings[i])
            row=[]
            for j in range(n if r else 1):
                angle=j*TAU/n
                row.append(len(verts));verts.append((r*cos(angle),r*sin(angle),z));uv.append((j/n,length))
            if not r:row*=n
            ids.append(row)
            if i:
                for j in range(n):
                    a,b=ids[-2][j-1],ids[-2][j]
                    d,c=row[j-1],row[j]
                    if a!=b or c!=d:faces.append(tuple(dict.fromkeys((a,b,c,d))))
        o=self.mesh(parent,name,mat,verts,faces,p,uv,smooth)
        uvl=o.data.uv_layers.active.data
        for poly in o.data.polygons:
            if any(uvl[i].uv.x>.79 for i in poly.loop_indices):
                for i in poly.loop_indices:
                    if uvl[i].uv.x<.15:uvl[i].uv.x+=1
            for i in poly.loop_indices:uvl[i].uv.y*=4.5
        return o
    def cylinder(self,parent,name,mat,r,z1,z2,p=(0,0,0),n=28,bevel=0):
        profile=[(0,z1),(r,z1),(r,z2),(0,z2)]
        if bevel:
            b=min(bevel,(z2-z1)*.48,r*.6)
            profile=[(0,z1),(r-b,z1),(r-.29*b,z1+.29*b),(r,z1+b),(r,z2-b),(r-.29*b,z2-.29*b),(r-b,z2),(0,z2)]
        return self.lathe(parent,name,mat,profile,p,n,bevel>0)
    def torus(self,parent,name,mat,r,s,z,p=(0,0,0),n=32,k=8):
        return self.lathe(parent,name,mat,[(r+s*cos(TAU*j/k),z+s*sin(TAU*j/k)) for j in range(k+1)],p,n)
    def socket(self):
        self.section("PigmentPencil")
        pen=self.obj(self.ctx.root,'Pencil',p=self.ctx.xyz(-2.13,.425,-.133))
        pen.rotation_mode='QUATERNION'
        pen.rotation_quaternion=Quaternion((.68877163424,-.22617567524,.005642310136,-.68877163424))
        self.lathe(pen,'Graphite','Lead',[(0,0),(.0012,.0038),(.0034,.0116),(0,.0116)],n=16)
        self.lathe(pen,'CarvedNib','Basswood',[(.0034,.0116),(.0102,.0326)],n=12,smooth=False)
        self.cylinder(pen,'Lacquer','Vermilion',.0102,.0326,.1416,n=12)
        for i in range(12):
            a=TAU*i/12
            self.mesh(pen,'PinStripe','Coral',
              [(.010218*cos(a+t),.010218*sin(a+t),z) for t,z in [(-.005,.034),(.005,.034),(.005,.139),(-.005,.139)]],[(0,1,2,3)])
        self.cylinder(pen,'Crimp','Brass',.0105,.1416,.1536,n=24,bevel=.0006)
        for z in [.134,.1397,.1449,.1518]:self.torus(pen,'Stamp','Gilt',.0102 if z<.14 else .0105,.00026,z,n=24,k=6)
        self.cylinder(pen,'Eraser','Rubber',.0099,.1536,.1706,n=24,bevel=.002)
        stand=self.obj(self.ctx.root,'NibStand',p=self.ctx.xyz(-2.13,.405,-.133))
        stand.rotation_euler.z=-pi/2
        self.lathe(stand,'Stoneware','Glaze',[(0,0),(.027,0),(.0285,.0007),(.029,.002),(.0284,.005),
            (.027,.011),(.024,.016),(.021,.019),(.007,.019),(.006,.017),(.005,.010),(0,.010)],n=48)
        self.torus(stand,'GildedFoot','Brass',.0287,.00047,.0031)
        self.lathe(stand,'Collar','Gilt',[(.021,.0186),(.022,.019),(.021,.02),(.007,.02),(.0067,.019)],n=48)
        self.cylinder(stand,'Recess','Abyss',.00695,.0197,.02001)
        for i in range(16):
            a=i*TAU/16
            center=[(.0275*cos(a),.0275*sin(a),.010)]
            for j in range(8):
                rad=.004 if j%2==0 else .00125
                az=a+rad*cos(j*pi/4)/.027
                rise=rad*sin(j*pi/4)
                R=.0276-rise*.344
                center.append((R*cos(az),R*sin(az),.010+rise))
            self.mesh(stand,'VitreousStar','Gilt',center,[(0,j+1,1+(j+1)%8) for j in range(8)])
def build(ctx):
    bench=Bench(ctx)
    bench.socket()
    import draught,lamphouse,toolshelf
    bench.painted()
    bench.section('DraftingTable')
    g=bench.obj(ctx.root,'Bench',p=ctx.xyz(-2.08,0,0))
    g.rotation_euler.z=-pi/2
    draught.surface(bench,g);draught.drawers(bench,g);draught.paper(bench,g);draught.saddle(bench)
    toolshelf.laptop(bench,g);toolshelf.ceramics(bench,g);toolshelf.tray(bench,g)
    import gallery
    gallery.gallery(bench,g)
    lamphouse.create(bench)
