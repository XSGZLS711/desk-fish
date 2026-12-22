"""台面与器具的实尺度纹理、角线、车木和圆角木作。"""
import bpy, numpy as np
from pathlib import Path
from math import pi,sin,cos,sqrt,atan2
from mathutils import Vector
T=2*pi
class Craft:
    def section(self,label):
        group=bpy.data.collections.new('desk_'+label)
        self.ctx.collection.children.link(group)
        self.group=group
    def image(self,name,pixels,linear=False):
        h,w=pixels.shape[:2]
        data=bpy.data.images.new('desk_'+name,w,h,alpha=False,float_buffer=False)
        if linear:data.colorspace_settings.name='Non-Color'
        data.pixels.foreach_set(np.dstack([np.clip(pixels,0,1),np.ones((h,w))]).astype('f').ravel())
        data.pack()
        return data
    def finish(self,mat,albedo=None,normal=None,strength=.5,light=0):
        m=self.mat[mat];nodes=m.node_tree.nodes;wire=m.node_tree.links.new
        shader=nodes.get('Principled BSDF')
        if albedo:
            paint=nodes.new('ShaderNodeTexImage');paint.image=albedo;paint.location=(-740,350)
            wire(paint.outputs[0],shader.inputs['Base Color'])
            if light:
                wire(paint.outputs[0],shader.inputs['Emission Color']);shader.inputs['Emission Strength'].default_value=light
        if normal:
            tex=nodes.new('ShaderNodeTexImage');tex.image=normal;tex.location=(-755,-110)
            bump=nodes.new('ShaderNodeNormalMap');bump.location=(-394,-118)
            bump.inputs[0].default_value=strength
            wire(tex.outputs[0],bump.inputs['Color']);wire(bump.outputs[0],shader.inputs['Normal'])
        return shader
    def painted(self):
        for name,r in [('Walnut',.445),('Pear',.372),('Cedar',.416),('InkWood',.445),('Pale',.487)]:
            self.material(name,0x875032,r)
        # 实尺度长纹木片。表层年轮、细长毛孔和微法线分别生成，木纹沿板材局部轴。
        h,w=384,1024
        y,x=np.mgrid[0:h,0:w]/np.array([h,w])[:,None,None]
        rng=np.random.default_rng(1567)
        def wave(ux,vy,seed=0):return np.sin(T*(ux*x+vy*y)+seed)
        bend=y+.017*wave(1,2,2.8)+.007*wave(2,-3)+.0037*wave(3,4,4)+.002*wave(4,-12,1)
        line=np.sin(T*52*bend+.10*wave(9,26))
        growth=.052*np.sin(T*9*bend)+.027*line-.087*(.5+.5*line)**7-.017*np.sin(1434*bend)
        grain=np.repeat(rng.normal(0,.024,(h,w//8)),8,axis=1)
        grain=(grain+np.roll(grain,3,1)+np.roll(grain,5,1))/3
        pores=(rng.uniform(size=(h,w))>.987).astype(float)
        pores=pores+.74*np.roll(pores,1,1)+.31*np.roll(pores,-1,1)
        grain+=growth-.086*pores+rng.normal(0,.012,(h,w))
        dz,dx=np.gradient(grain)
        normal=self.image('PlanedGrain',np.dstack([.5-.37*dx,.5-2.29*dz,np.ones_like(dx)]),True)
        for name,rgb in [('Walnut',(.44,.234,.144)),('Pear',(.789,.496,.286)),('Cedar',(.627,.345,.185)),('InkWood',(.199,.229,.326)),('Pale',(.86,.642,.406))]:
            image=self.image(name,((1+grain[:,:,None])*np.array(rgb)[None,None,:]))
            bs=self.finish(name,image,normal,.42)
            bs.inputs['Coat Weight'].default_value=.152;bs.inputs['Coat Roughness'].default_value=.38
        self.material('Twilled',0x2e4266,.918)
        h,w=384,384
        y,x=np.mgrid[0:h,0:w]/np.array([h,w])[:,None,None]
        twill=wave(133,0)+wave(0,133)+.47*wave(31,31)
        fold=(1+.043*twill+.041*rng.normal(size=(h,w)))
        pixels=(np.array([.26,.337,.46])[None,None,:]*fold[:,:,None])
        dy,dx=np.gradient(twill*.151)
        cloth=self.image('NavyCanvas',pixels)
        fine=self.image('Weft',np.dstack([.5-dx,.5-dy,np.ones_like(dx)]),True)
        self.finish('Twilled',cloth,fine,.73).inputs['Sheen Weight'].default_value=.182
        self.material('Hot',0xffe283,.43)
        hot=self.mat['Hot'].node_tree.nodes.get('Principled BSDF')
        hot.inputs['Emission Color'].default_value=(1,.647,.206,1);hot.inputs['Emission Strength'].default_value=2.2
        for name,col,r,met in [('Honey',0xab682f,.431,.364),('Midnight',0x213451,.29,.13),('GlazeWhite',0xfff0d4,.26,.036),
           ('Aluminum',0xb9c6d6,.389,.707),('GraphiteAl',0x424a66,.462,.61),('Hide',0x6c3c23,.748,.008),
           ('Canvas',0xfff2d1,.936,.01),('Fiber',0xf1ddba,.897,.0),('Sea',0x439798,.35,.1),
           ('Moss',0x3c643e,.64,.0),('Pistachio',0x829749,.69,.0),('Petal',0xe4a280,.59,.0)]:
            self.material(name,col,r,met)
        # 铜器氧化留在锤纹和凹点；釉面层的稀疏铁斑与流釉明度独立于灯光。
        h,w=256,512
        y,x=np.mgrid[0:h,0:w]/np.array([h,w])[:,None,None]
        def enamel(label,rgb,metal=False):
            fog=wave(2,5)+wave(9,-3,.218)+.42*wave(27,19)+.49*wave(3,24,1)
            dots=rng.random((h,w))>(.986 if metal else .99836)
            oxide=np.zeros_like(fog)
            for i in (-1,0,1):
                for j in (-1,0,1):oxide+=np.roll(np.roll(dots,i,0),j,1)*(.94 if i==j==0 else .096)
            grain=rng.normal(size=(h,w))
            raw=1+(.017 if not metal else .037)*fog+grain*(.018 if not metal else .029)-oxide*(.38 if not metal else .255)
            if metal:raw+=.022*wave(3,94,.4)+.019*wave(7,61)
            paint=self.image(label+'Enamel',np.array(rgb)[None,None,:]*raw[:,:,None])
            dy,dx=np.gradient(oxide*.162+.021*grain+.083*fog)
            nrm=self.image(label+'Texture',np.dstack([.5-dx,.5-dy,np.ones_like(dx)]),True)
            return self.finish(label,paint,nrm,.604 if not metal else .748)
        self.material('SaltBrass',0xcb9454,.39,.807)
        enamel('SaltBrass',(.803,.546,.263),True)
        enamel('GlazeWhite',(.951,.902,.815))
        self.material('DeepBlue',0x204978,.31,.062)
        enamel('DeepBlue',(.166,.262,.424))
        for source in sorted((Path(__file__).parent/'pigment').glob('*.png')):
            pic=bpy.data.images.load(str(source));pic.pack()
            self.material(source.stem,0xffffff,.32 if 'Screen' in source.stem else .886)
            self.finish(source.stem,pic,light=.26 if 'Screen' in source.stem else 0)
    def bevel(self,o,r,n=3):
        if r<=0:return o
        b=o.modifiers.new('Edge break','BEVEL');b.width=r;b.segments=n;b.limit_method='ANGLE';b.angle_limit=.63;b.harden_normals=True
        b=o.modifiers.new('Face weighting','WEIGHTED_NORMAL');b.keep_sharp=True
        return o
    def block(self,g,name,mat,p,size,r=.002,n=3,axis=None):
        x,y,z=[l*.5 for l in size]
        pts=[(i*x,j*y,k*z) for k in (-1,1) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        fs=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,i+4) for i in range(4)]
        o=self.mesh(g,name,mat,pts,fs,p)
        if mat in ('Walnut','Pear','Cedar','Pale','InkWood'):
            uv=o.data.uv_layers.new(name='QuarterSawn')
            offset=self.rng.random()
            for f in o.data.polygons:
                indices=np.argsort(np.abs(tuple(f.normal)))[:2]
                a,b=sorted(indices,key=lambda i:-(20 if axis==i else size[i]))
                for i in f.loop_indices:
                    xyz=pts[o.data.loops[i].vertex_index]
                    uv.data[i].uv=(offset+xyz[a]*1.12,offset+xyz[b]*2.78)
        return self.bevel(o,min(r,min(size)*.46),n)
    def rod(self,g,name,mat,a,b,r,n=12):
        v=Vector(b)-Vector(a)
        o=self.cylinder(g,name,mat,r,0,v.length,a,n)
        return self.aim(o,v)
    def aim(self,o,d):
        o.rotation_mode='QUATERNION';o.rotation_quaternion=Vector(d).to_track_quat('Z','Y');return o
    def cord(self,g,name,mat,path,r,k=1,loop=False):
        data=bpy.data.curves.new('desk_'+name,'CURVE');data.dimensions='3D'
        data.bevel_depth=r;data.bevel_resolution=k;data.resolution_u=3;data.use_fill_caps=True
        s=data.splines.new('POLY')
        s.points.add(len(path)-1)
        for v,p in zip(s.points,path):v.co=(*p,1)
        s.use_cyclic_u=loop;data.materials.append(self.mat[mat])
        return self.obj(g,name,data)
    def sphere(self,g,name,mat,p,s,n=16,k=9):
        x,y,z=s
        o=self.lathe(g,name,mat,[(0 if i in (0,k) else x*sin(pi*i/k),-z*cos(pi*i/k)) for i in range(k+1)],p,n)
        o.scale.y=y/x
        return o
    def panel(self,g,name,mat,p,w,h):
        pts=[(-w*.5,0,-h*.5),(-w*.5,0,h*.5),(w*.5,0,h*.5),(w*.5,0,-h*.5)]
        return self.mesh(g,name,mat,pts,[(0,1,2,3)],p,[(0,0),(0,1),(1,1),(1,0)])
    def screw(self,g,point,r,name='Fastener'):
        head=self.obj(g,name,p=point)
        self.cylinder(head,'Socket','Bronze',r,0,r*.23,n=14,bevel=.0003)
        self.cylinder(head,'Head','Gilt',r*.86,.00042,r*.35,n=14,bevel=.0005)
        mark=self.block(head,'Slot','Hide',(0,0,r*.349),(r*1.19,r*.194,.00017),.00005,1)
        mark.rotation_euler.z=self.rng.random()*pi
        return head
