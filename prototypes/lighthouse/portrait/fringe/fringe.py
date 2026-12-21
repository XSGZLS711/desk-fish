"""灯塔画室的额发。分件与母工程读同一组局部造型，组装时才加 Head 蒙皮。"""
from importlib.util import module_from_spec,spec_from_file_location
from pathlib import Path
import bpy,bmesh

spec=spec_from_file_location('_studio_fringe_loom',Path(__file__).with_name('loom.py'))
loom=module_from_spec(spec)
spec.loader.exec_module(loom)

spec=spec_from_file_location('_studio_fringe_whispers',Path(__file__).with_name('whispers.py'))
whispers=module_from_spec(spec)
spec.loader.exec_module(whispers)

def trim():
    # 只处理这次导入的 H3.5 副本。03 保留原有鬓角形态键和 Head 权重。
    old=next(o for o in bpy.data.objects if o.name.startswith('actor_27 '))
    cheek=next(o for o in bpy.data.objects if o.name.startswith('actor_03 '))
    if not old.parent:raise ValueError('原型的额发挂点已变化')
    bpy.data.objects.remove(old,do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=cheek
    cheek.select_set(True)
    cheek.active_shape_key_index=0
    bpy.ops.object.mode_set(mode='EDIT')
    try:
        bm=bmesh.from_edit_mesh(cheek.data)
        cut=[]
        for f in bm.faces:
            x,z,y=f.calc_center_median()
            if loom.shell(x,y,-z):cut.append(f)
        if len(cut)!=4709:raise ValueError('原 03 的刘海分界已变化 '+str(len(cut)))
        bmesh.ops.delete(bm,geom=cut,context='FACES')
        bmesh.update_edit_mesh(cheek.data,loop_triangles=True,destructive=True)
    finally:bpy.ops.object.mode_set(mode='OBJECT')
    print('旧刘海裁除 27 与 03 的',len(cut),'面，左鬓保留',len(cheek.data.polygons),'面',flush=True)

def hair_dye(prefix):
    mat=bpy.data.materials.new(prefix+'NightBlue')
    mat.use_nodes=True
    mat.diffuse_color=loom.DYE+(1.,)
    nodes=mat.node_tree.nodes
    bsdf=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    pigment=nodes.new('ShaderNodeVertexColor')
    pigment.layer_name='Silk'
    pigment.location=(-360,320)
    mat.node_tree.links.new(pigment.outputs['Color'],bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value=.723
    bsdf.inputs['Specular IOR Level'].default_value=.167
    return mat

def build(ctx,arm=None):
    if arm is not None:trim()
    prefix='actor_Fringe_' if arm is not None else 'fringe_'
    studio=bpy.data.collections.new(prefix+'Crown')
    ctx.collection.children.link(studio)
    mat=hair_dye(prefix)
    for tag,weave in [*loom.pieces(),('Whispers',whispers.weave(loom))]:
        if arm is not None and tag=='Whispers':prefix='actor_'
        mesh=bpy.data.meshes.new(prefix+tag)
        mesh.from_pydata([ctx.xyz(*v) for v in weave.v],[],weave.f)
        mesh.update()
        if mesh.validate(verbose=True):raise ValueError('发束拓扑无效 '+tag)
        mesh.materials.append(mat)
        for face in mesh.polygons:face.use_smooth=True
        layer=mesh.color_attributes.new(name='Silk',type='FLOAT_COLOR',domain='POINT')
        layer.data.foreach_set('color',[x for row in weave.colors for x in row])
        uv=mesh.uv_layers.new(name='Fibre')
        uv.data.foreach_set('uv',[x for loop in mesh.loops for x in weave.uv[loop.vertex_index]])
        obj=bpy.data.objects.new(prefix+tag,mesh)
        studio.objects.link(obj)
        obj.parent=arm if arm is not None else ctx.root
        if arm is not None:
            if tag=='Whispers':
                bones={b.name.replace('.',''):b.name for b in arm.pose.bones}
                slots={k:obj.vertex_groups.new(name=bones[k]) for k in ('Head','Hair','HairEnd','CurlL','CurlR')}
                for i,groups in enumerate(weave.groups):
                    for name,value in groups:
                        if value>0:slots[name].add([i],value,'REPLACE')
                obj.modifiers.new('游丝 · 耳后与发尾','ARMATURE').object=arm
                continue
            w=obj.vertex_groups.new(name='Head')
            w.add(list(range(len(mesh.vertices))),1.,'REPLACE')
            obj.modifiers.new('额发 · 随头','ARMATURE').object=arm
