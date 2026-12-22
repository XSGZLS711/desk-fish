"""两台相机、两个独立场景，共用原始集合。外壳只用视图层的原生排除开关控制。"""
import bpy
INSIDE='01 灯塔画室'
OUTSIDE='02 岛外灯塔'
def walk(root):
    if root.name=='coast_ExteriorSet':return root
    for sub in root.children:
        found=walk(sub)
        if found:return found
def shell(scene):
    layer=scene.view_layers[0]
    if not layer.layer_collection:
        with bpy.context.temp_override(scene=scene,view_layer=layer):
            bpy.context.evaluated_depsgraph_get()
            layer.update()
    result=walk(layer.layer_collection)
    if not result:raise ValueError('缺少完整外壳集合')
    return result
def apply(scene):
    if bpy.data.scenes.get(OUTSIDE):return
    scene.name=INSIDE
    outside=bpy.data.scenes.new(OUTSIDE)
    for c in tuple(scene.collection.children):outside.collection.children.link(c)
    outside.world=scene.world
    outside.unit_settings.system='METRIC'
    outside.camera=bpy.data.objects['Studio_Island']
    outside.render.engine='CYCLES'
    outside.cycles.device='CPU'
    for a in ['samples','max_bounces','diffuse_bounces','glossy_bounces','sample_clamp_indirect','use_denoising']:
        setattr(outside.cycles,a,getattr(scene.cycles,a))
    for a in ['resolution_x','resolution_y','resolution_percentage']:
        setattr(outside.render,a,getattr(scene.render,a))
    outside.render.image_settings.file_format='PNG'
    outside.render.image_settings.color_mode='RGB'
    outside.render.filepath='//岛外灯塔.png'
    outside.view_settings.view_transform=scene.view_settings.view_transform
    outside.view_settings.look=scene.view_settings.look
    outside.view_settings.exposure=scene.view_settings.exposure
    skylight(scene,outside)
    ext=bpy.data.collections['coast_ExteriorSet']
    ext.hide_viewport=ext.hide_render=False
    shell(scene).exclude=True
    shell(outside).exclude=False
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':area.spaces.active.use_local_camera=False
    bpy.context.view_layer.update()
    verify(scene)
def verify(scene):
    out=bpy.data.scenes[OUTSIDE]
    assert scene.name==INSIDE and scene.camera.name=='Studio_Camera' and out.camera.name=='Studio_Island'
    assert shell(scene).exclude and not shell(out).exclude
    assert set(scene.objects)==set(out.objects),'室内和室外未共用同一套对象'
    return {'default':scene.name,'linked':out.name,'camera':out.camera.name,'sameObjectIDs':len(scene.objects),
            'innerShellExcluded':shell(scene).exclude,'outerShellExcluded':shell(out).exclude,
            'sameCollections':set(scene.collection.children)==set(out.collection.children)}

def skylight(scene,outside):
    # 外景以大面积的淡蓝天光补足岛岸背光。光源、灯塔和地平线仍是同一套对象。
    outside.world=scene.world.copy()
    outside.world.name='Harbour_Sky'
    shade=outside.world.node_tree.nodes.get('Background')
    shade.inputs[0].default_value=(.476,.623,.87,1)
    shade.inputs[1].default_value=1.004
    outside.view_settings.look='None'
    outside.view_settings.exposure=-.344

def reopen(path):
    """后台重开校验，不改盘上工程。每次模拟原生场景切换后核对活动相机和可见物。"""
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    from json import dumps
    window=bpy.context.window
    assert window.scene.name==INSIDE
    states=[]
    for name in [INSIDE,OUTSIDE,INSIDE]:
        if window.scene.name!=name:window.scene=bpy.data.scenes[name]
        sc=window.scene
        bpy.context.view_layer.update()
        cams=[a.spaces.active for a in window.screen.areas if a.type=='VIEW_3D']
        visible=bpy.context.visible_objects
        marks={}
        for label in ['actor_','desk_','bay_','bed_','coast_']:
            faces=0
            for obj in visible:
                if obj.type!='MESH' or not obj.name.startswith(label):continue
                center=obj.matrix_world @ ((Vector(obj.bound_box[0])+Vector(obj.bound_box[6]))*.5)
                p=world_to_camera_view(sc,sc.camera,center)
                if 0<p.x<1 and 0<p.y<1 and .01<p.z<250:faces+=1
            marks[label]=faces
        info={'name':name,'camera':sc.camera.name,'viewport':[{
            'camera':space.camera.name if space.camera else None,'local':space.use_local_camera,
            'projection':space.region_3d.view_perspective,'overlay':space.overlay.show_overlays,
            'shading':space.shading.type,'mode':space.shading.color_type} for space in cams],
            'inFrustumByCenter':marks,'external':not shell(sc).exclude}
        states.append(info)
        path.write_text(dumps(states,ensure_ascii=False,indent=2))
        print('开箱场景',info,flush=True)
        assert cams and info['external']==(name==OUTSIDE)
        assert all(s.region_3d.view_perspective=='CAMERA' and not s.use_local_camera for s in cams)
        assert all(s.camera==sc.camera for s in cams)
        if name==INSIDE:assert all(marks.get(t,0)>0 for t in ['actor_','desk_','bay_','bed_'])
