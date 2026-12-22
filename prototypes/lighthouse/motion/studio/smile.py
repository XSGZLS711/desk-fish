"""把生活版原口形的张开、嘴角与舌尖分层，绑定在头骨上。每个顶点向原面颊投射，转换为同一曲面。"""
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from textile import ease

def greeting(w,arm):
    parts=list(w.ctx.collection.all_objects)
    face=next(obj for obj in parts if obj.name.startswith('actor_09'))
    for obj in parts:
        if obj.name.startswith(('actor_嘴角','actor_下唇')):
            obj.hide_render=True
            obj.hide_viewport=True
    bvh=BVHTree.FromPolygons([v.co for v in face.data.vertices],[tuple(poly.vertices) for poly in face.data.polygons])
    material=w.mat('Laugh',0x8a2536,.82)
    tree=material.node_tree
    shader=next(o for o in tree.nodes if o.type=='BSDF_PRINCIPLED')
    color=tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name='Warmth';color.location=(-422,20)
    tree.links.new(color.outputs['Color'],shader.inputs['Base Color'])
    tree.links.new(color.outputs['Color'],shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value=.32
    shader.inputs['Specular IOR Level'].default_value=.09
    def point(u,v,opened=0.,warm=0.,focus=0.):
        a=2*u-1
        edge=1-a*a
        x=a*(16.4+14.2*warm-3.3*focus)
        h=610.-9.*warm-1.67*warm*abs(a)*a+(3.7+6.9*warm-9.*focus-5.2*opened)*edge
        t=2.36+24.*opened*edge
        y=h-1.4+v*t
        hit,_,_,_=bvh.ray_cast(Vector((x/200,-2.,(701-y)/200)),Vector((0,1,0)),1.)
        if hit is None:raise ValueError('口型超出脸颊')
        return hit.x,hit.z,.0034-hit.y
    w.section('Portrait')
    # V 从上到下，正面法线需翻转。0 为抿唇，1 为招手时的笑容。
    l,n=38,10
    mouth=w.panel('Smile',arm,material,l,n,point,(1,1),cyclic=False,reverse=True)
    op=mouth.data.color_attributes.new('Warmth','FLOAT_COLOR','POINT')
    mouth.shape_key_add(name='Basis',from_mix=False)
    # 与实时口型同样分离嘴角、开口和专注，原生窗边片亦可逐项编辑。
    smile=mouth.shape_key_add(name='Warmth',from_mix=False)
    open_lip=mouth.shape_key_add(name='WhisperSmile',from_mix=False)
    focus=mouth.shape_key_add(name='Focus',from_mix=False)
    basis=mouth.data.shape_keys.key_blocks[0]
    for i in range((l+1)*(n+1)):
        u=i%(l+1)/l;v=i//(l+1)/n;a=2*u-1
        basis.data[i].co=w.ctx.xyz(*point(u,v))
        smile.data[i].co=w.ctx.xyz(*point(u,v,warm=1.))
        open_lip.data[i].co=w.ctx.xyz(*point(u,v,opened=1.))
        focus.data[i].co=w.ctx.xyz(*point(u,v,focus=1.))
        lit=ease((v-.42-.52*a*a)*4.7)*ease((.796-abs(a))*3)
        op.data[i].color=(.231+.12*v+.51*lit,.009+.007*v+.132*lit,.024+.026*v+.101*lit,1.)
    smile.value=1.
    open_lip.value=.62
    g=mouth.vertex_groups.new(name='Head');g.add(list(range((l+1)*(n+1))),1.,'REPLACE')
    mouth.modifiers.new('颌面联动','ARMATURE').object=arm
    mouth.visible_shadow=False
