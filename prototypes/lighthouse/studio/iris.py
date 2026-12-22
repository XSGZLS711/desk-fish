"""在眼睑形态键之后、头骨变换之前写局部投影。眼睑收拢时不压缩虹膜直径。"""
from pathlib import Path
import bpy,numpy as np,sys
HERE=Path(__file__).resolve().parents[1]
UV='眼眸 · 头部空间'
SPAN=156.
def reference():
    folder=str(HERE/'portrait/eyes');sys.path.insert(0,folder)
    try:
        import pigment
        return pigment
    finally:sys.path.remove(folder)
def label(side):return '晨星 · 蓝虹膜'+(' 左' if side==1 else ' 右')
def pigment(side):
    tag=label(side)
    if bpy.data.images.get(tag):return bpy.data.images[tag]
    p=reference()
    n=416;x0,y0=p.center(side)
    y,x=np.indices((n,n),dtype=float)
    c=p.water(x0+((x+.5)/n-.5)*SPAN,y0+((y+.5)/n-.5)*SPAN,side)
    colors=np.dstack((c,np.ones((n,n))))
    image=bpy.data.images.new(tag,n,n,alpha=False,float_buffer=False)
    image.pixels.foreach_set(colors.astype('f').ravel());image.pack()
    return image
def coords(x,y):
    return (.5-x/SPAN,.5-y/SPAN,0.)
def graph(ob,off):
    ng=bpy.data.node_groups.new('眼色 · '+ob.name,'GeometryNodeTree')
    for io in ('INPUT','OUTPUT'):ng.interface.new_socket(name='Geometry',in_out=io,socket_type='NodeSocketGeometry')
    def box(kind,x,y):
        a=ng.nodes.new(kind);a.location=(x,y);return a
    geo=box('NodeGroupInput',-280,300)
    out=box('NodeGroupOutput',640,300)
    pos=box('GeometryNodeInputPosition',-650,-50)
    split=box('ShaderNodeSeparateXYZ',-460,-50)
    merge=box('ShaderNodeCombineXYZ',-260,-50)
    project=box('ShaderNodeVectorMath',-35,-50);project.operation='MULTIPLY_ADD'
    project.inputs[1].default_value=(200./SPAN,200./SPAN,0.)
    project.inputs[2].default_value=off
    uv=box('GeometryNodeStoreNamedAttribute',308,265)
    uv.domain='CORNER';uv.data_type='FLOAT2'
    uv.inputs['Name'].default_value=UV
    connect=ng.links.new
    connect(geo.outputs[0],uv.inputs['Geometry']);connect(pos.outputs[0],split.inputs[0])
    connect(split.outputs[0],merge.inputs[0]);connect(split.outputs[2],merge.inputs[1])
    connect(merge.outputs[0],project.inputs[0]);connect(project.outputs['Vector'],uv.inputs['Value'])
    connect(uv.outputs[0],out.inputs[0])
    mod=ob.modifiers.new('眼神 · 变形后投影','NODES')
    mod.node_group=ng
    ob.modifiers.move(len(ob.modifiers)-1,0)
    return ng,project.inputs[2]
def paint(ob,sign):
    m=ob.data.materials[0].copy();m.name='眼神 · '+ob.name;ob.data.materials[0]=m
    nt=m.node_tree
    bs=next(o for o in nt.nodes if o.type=='BSDF_PRINCIPLED')
    k=nt.nodes.new('ShaderNodeUVMap');k.uv_map=UV;k.location=(-770,-286)
    tex=nt.nodes.new('ShaderNodeTexImage');tex.image=pigment(sign)
    tex.location=(-520,-272);tex.label='虹膜 · 星光';tex.extension='EXTEND'
    nt.links.new(k.outputs[0],tex.inputs[0])
    nt.links.new(tex.outputs[0],bs.inputs['Base Color']);nt.links.new(tex.outputs[0],bs.inputs['Emission Color'])
    nt.nodes.active=tex
    ob.data.uv_layers.active=ob.data.uv_layers[UV]
    ob.data.uv_layers[UV].active_render=True
def apply(ob,sign,track=None,curve=None):
    if ob.modifiers.get('眼神 · 变形后投影'):return
    if not ob.data.uv_layers.get(UV):ob.data.uv_layers.new(name=UV)
    base=coords(*reference().center(sign))
    ng,channel=graph(ob,base)
    if track:
        path=channel.path_from_id('default_value')
        uv=[]
        for row in track:
            x,g,y=row['paint']
            uv.append(coords(sign*x+g,y))
        for k in range(2):curve(ng,path,[u[k] for u in uv],k)
    paint(ob,sign)
def install(scene):
    import crease
    cheek=next(o for o in scene.objects if o.name.startswith('actor_09 '))
    if not cheek.modifiers.get('眼睑 · 实体色票'):crease.install(cheek)
    for name,sign in [('Left',1),('Right',-1)]:apply(scene.objects['actor_'+name],sign)
    bpy.context.view_layer.update()
def inspect(ob):
    q=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());geo=q.data
    uv=geo.uv_layers.get(UV)
    if not uv:return
    assert geo.uv_layers.active.name==UV
    assert ob.data.materials[0].node_tree.nodes.active.image.name==label(1 if ob.name.endswith('Left') else -1)
    c=np.empty((len(geo.loops),2),'f')
    uv.uv.foreach_get('vector',c.ravel())
    assert np.isfinite(c).all()
    return [list(map(float,k)) for k in (c.min(axis=0),c.max(axis=0))]
