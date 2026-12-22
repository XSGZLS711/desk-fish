"""上睑折入处与面颊是一张皮肤。眼睑闭合时褶影松开，实体查看与着色器都跟随同一标量。"""
import bpy
import numpy as np
from expressive import CTRL,PROP
LAYER='上睑 · 两色'
ACTIVE='上睑 · 活动'
ATLAS='上睑 · 双层色票'
def drive(socket,lo,delta,track,writer):
    if track:
        path=socket.path_from_id('default_value')
        writer(socket.id_data,path,[lo+delta*(1-f['soft']) for f in track])
        return
    socket.default_value=lo
    f=socket.driver_add('default_value')
    f.driver.type='AVERAGE'
    v=f.driver.variables.new()
    v.name='Lid';v.type='SINGLE_PROP'
    v.targets[0].id=bpy.data.objects[CTRL];v.targets[0].data_path='["'+PROP+'"]'
    k=f.modifiers.new('GENERATOR')
    k.mode='POLYNOMIAL';k.poly_order=1
    k.coefficients=(lo,delta*.942)
def tones(g):
    uv=g.uv_layers['Lid']
    loop=np.empty((len(g.loops),2),'f');uv.uv.foreach_get('vector',loop.ravel())
    idx=np.empty(len(g.loops),'i');g.loops.foreach_get('vertex_index',idx)
    rgb=np.empty((len(g.vertices),4),'f')
    rgba=g.color_attributes['Watercolor'];rgba.data.foreach_get('color',rgb.ravel())
    factor=loop[:,0]*.09+(1-loop[:,1])*.265
    d=np.array([.61,1.,.83])
    clear=rgb.copy()
    clear[idx,:3]=rgb[idx,:3]*(1-np.outer(loop[:,0]*.09,d))/(1-np.outer(factor,d))
    light=g.color_attributes.new('展开','FLOAT_COLOR','POINT')
    light.data.foreach_set('color',clear.ravel())
    cursor=np.empty(len(g.polygons),'i');g.polygons.foreach_get('loop_start',cursor)
    n=np.diff(np.r_[cursor,len(idx)])
    width=384
    rows=(len(n)+width-1)//width
    atlas=np.ones((2,rows*width,4),'f')
    for i,c in enumerate([rgb,clear]):
        values=np.add.reduceat(c[idx],cursor,axis=0)/n[:,None]
        atlas[i,:len(n),:3]=np.clip(values[:,:3],0,1)
    atlas=np.where(atlas<.0031308,atlas*12.92,1.055*atlas**(1/2.4)-.055)
    img=bpy.data.images.new(ATLAS,width,rows*2,alpha=False,float_buffer=False)
    atlas=atlas.reshape(2,rows,width,4).transpose(1,0,2,3)
    img.pixels.foreach_set(atlas.astype('f').ravel());img.pack()
    ids=np.repeat(np.arange(len(n)),n)
    base=np.column_stack([(ids%width+.5)/width,(2*(ids//width)+.5)/(rows*2)]).astype('f')
    for name in (LAYER,ACTIVE):
        layer=g.uv_layers.new(name=name)
        layer.uv.foreach_set('vector',base.ravel())
    g.uv_layers.active=layer;layer.active_render=True
    return img
def install(ob,track=None,writer=None):
    # 01 和 03 用各自的混合因子、修改器与时间。共享的只是两张底色数据。
    g=ob.data
    m=g.materials[0]
    if track:
        m=m.copy()
        g.materials[0]=m
        m.node_tree.animation_data_clear()
        img=bpy.data.images[ATLAS]
    else:img=tones(g)
    nt=m.node_tree
    if not track:
        bs=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
        a=next(n for n in nt.nodes if n.type=='VERTEX_COLOR')
        a.location=(-640,-8)
        b=nt.nodes.new('ShaderNodeVertexColor');b.layer_name='展开';b.location=(-640,-220)
        blend=nt.nodes.new('ShaderNodeMixRGB');blend.name='眼皮明暗';blend.location=(-336,-4)
        nt.links.new(a.outputs[0],blend.inputs[1]);nt.links.new(b.outputs[0],blend.inputs[2])
        for slot in ('Base Color','Emission Color'):nt.links.new(blend.outputs[0],bs.inputs[slot])
        tex=nt.nodes.new('ShaderNodeTexImage');tex.image=img;tex.location=(-1040,-85);tex.interpolation='Linear';tex.name='眼皮预览'
    drive(nt.nodes['眼皮明暗'].inputs[0],0.,1.,track,writer)
    nt.nodes.active=nt.nodes['眼皮预览']
    ng=bpy.data.node_groups.new('目光 · '+ob.name,'GeometryNodeTree')
    for io in ('INPUT','OUTPUT'):ng.interface.new_socket(name='Geometry',in_out=io,socket_type='NodeSocketGeometry')
    def node(kind,x,y):
        a=ng.nodes.new(kind);a.location=(x,y);return a
    start=node('NodeGroupInput',-480,240);end=node('NodeGroupOutput',590,240)
    read=node('GeometryNodeInputNamedAttribute',-540,-65);read.data_type='FLOAT_VECTOR';read.inputs['Name'].default_value=LAYER
    scalar=node('ShaderNodeValue',-530,-274)
    drive(scalar.outputs[0],0.,1./img.size[1],track,writer)
    offset=node('ShaderNodeCombineXYZ',-316,-215)
    add=node('ShaderNodeVectorMath',-62,-49);add.operation='ADD'
    store=node('GeometryNodeStoreNamedAttribute',231,240);store.domain='CORNER';store.data_type='FLOAT2';store.inputs['Name'].default_value=ACTIVE
    link=ng.links.new
    link(start.outputs[0],store.inputs['Geometry']);link(read.outputs['Attribute'],add.inputs[0])
    link(scalar.outputs[0],offset.inputs[1]);link(offset.outputs[0],add.inputs[1])
    link(add.outputs[0],store.inputs['Value']);link(store.outputs[0],end.inputs[0])
    mod=ob.modifiers.new('眼睑 · 实体色票','NODES');mod.node_group=ng
    ob.modifiers.move(len(ob.modifiers)-1,0)
def verify(ob,q,value):
    g=q.data
    assert g.uv_layers.active.name==ACTIVE
    n=ob.data.materials[0].node_tree
    assert n.nodes.active.image.name==ATLAS
    assert abs(n.nodes['眼皮明暗'].inputs[0].default_value-value)<.0001
    def uvs(lbl):
        x=np.empty((len(g.loops),2),'f');g.uv_layers[lbl].uv.foreach_get('vector',x.ravel())
        return x
    shift=uvs(ACTIVE)-uvs(LAYER)
    err=float(np.max(abs(shift-[0.,value/n.nodes.active.image.size[1]])))
    assert err<.000001,(err,shift[0],value)
    return err
