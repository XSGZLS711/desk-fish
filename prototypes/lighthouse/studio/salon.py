"""背景、陈列、取景及主工程复拍。镜头以米和 36 mm 水平片门定义。"""
import bpy,scenes
from pathlib import Path
from mathutils import Vector
from math import sin,cos
def xyz(p):return (p[0],-p[2],p[1])
labels={'desk':'工作区与投影灯','bay':'海湾窗座与绘本','plush':'门边布偶和软墩','bed':'床榻软装与地毯','tower':'塔室、楼面与门柜','coast':'海岛、港口与塔外壳','actor':'啾啾和招呼动作'}
views={
 '脸部近景':((.093,.871,1.174),(.513,.845,.192),54),
 'Desk':((-1.04,1.01,.57),(-2.29,.51,-.24),28),
 'Window':((.025,.882,-.578),(-.623,.336,-1.96),34),
 'Companion':((1.047,.57,1.668),(.246,.45,2.114),42),
 'Bed':((.894,.868,.117),(1.97,.645,-.099),18),
 'Panes':((.623,1.178,-7.36),(-.204,.998,-.01),32),
 'Look':((-.265,.916,1.488),(.486,.94,.067),44),
 'Port':((7,1.2,-1.7),(2.56,1.114,-.429),47),
 'Island':((-9.274,3.671,20.079),(0,.055,0),29),
}
def mode(exterior=False):
    group=bpy.data.collections.get('coast_ExteriorSet')
    if group and bpy.data.scenes.get(scenes.OUTSIDE):
        group.hide_viewport=group.hide_render=False
        scenes.shell(bpy.context.scene).exclude=not exterior
    elif group:
        group.hide_render=not exterior
        group.hide_viewport=not exterior
    for obj in bpy.context.scene.objects:
        if obj.name.startswith('coast_Beam') and obj.parent and obj.parent.name=='coast_Rotor':
            obj.hide_render=True
    bpy.context.view_layer.update()
def install(scene):
    # 数据键稳定，只有大纲中的集合使用中文提示。首屏隐藏导引线和相机前的实心玻璃代理。
    for zone,label in labels.items():
        col=bpy.data.collections.get(zone+'_Studio')
        if col:col.name+='  ·  '+label
    for group in list(scene.collection.children):
        if group.name.startswith('glTF_not_exported') and not len(group.all_objects):
            bpy.data.collections.remove(group)
    for o in scene.objects:
        if o.name.startswith(('bay_Pane','bay_RainPane','coast_Sun','coast_SkyDome')):
            o.display_type='WIRE'
            o.visible_shadow=False
            if o.name.startswith('bay_RainPane'):o.hide_render=True
        if o.name.startswith(('coast_Beam','bed_Glass','tower_OrbGlass','tower_BlownGlass')):
            o.display_type='WIRE'
        if o.type=='ARMATURE':
            o.show_in_front=False
    for m in bpy.data.materials:
        nt=m.node_tree
        if not nt:continue
        bs=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not bs:continue
        color=bs.inputs.get('Base Color')
        m.diffuse_color=tuple(color.default_value)
        def image(sock):
            for e in sock.links:
                if e.from_node.type=='TEX_IMAGE':return e.from_node
                for inp in e.from_node.inputs:
                    im=image(inp)
                    if im:return im
        texture=image(color) or image(bs.inputs["Emission Color"])
        nt.nodes.active=texture or bs
    editor=bpy.data.texts.new('00 · 查看小屋')
    editor.write('灯塔画室  /  米制分件工程\n\n'+
        '\n'.join(zone+'_Studio    '+zh for zone,zh in labels.items())+
        '\n\n默认从门口向内看。小键盘 0 离开相机，Alt+H 仅恢复手动隐藏物体。相机集合内提供画桌、卧铺、窗座、小鲸及出岛取景。\n'+
        '顶部场景下拉可直接切换 01 灯塔画室 和 02 岛外灯塔。二者链接同一组原件，视图层和相机各自独立。\n'+
        '默认实体贴图预览，F12 使用 Cycles 处理织物、金属和光影。海天在此为静态材质，交互页随天气与时间变化。\n')
    group=bpy.data.collections.get('Studio_Camera_And_Lights')
    def place(label,data,p,t):
        o=bpy.data.objects.new('Studio_'+label,data);group.objects.link(o)
        o.location=xyz(p);o.rotation_euler=(Vector(xyz(t))-o.location).to_track_quat('-Z','Y').to_euler()
        return o
    for name,(p,t,lens) in views.items():
        data=bpy.data.cameras.new('Lens_'+name);data.lens=lens;data.clip_start=.009;data.clip_end=400;data.sensor_fit='HORIZONTAL'
        data.passepartout_alpha=1
        place(name,data,p,t)
    sun=bpy.data.lights.new('HoneySun','SUN');sun.color=(1,.587,.284);sun.energy=3.79;sun.angle=.058
    place('Sun',sun,(1.03,1.931,-5.927),(0,0,0))
    for name,pos,energy,r,color in [
        ('Reading',(2.065,1.06,-.732),3.35,.09,(1,.49,.19)),('Amber',(-2.23,.817,-.69),6.25,.149,(1,.49,.14)),
        ('Entry',(-.57,1.74,2.323),6.8,.138,(1,.533,.276)),('Sky',(-1.052,1.899,-1.66),19,.814,(.683,.76,1))]:
        light=bpy.data.lights.new(name,'POINT')
        light.energy=energy;light.shadow_soft_size=r;light.color=color;place(name,light,pos,(0,0,0))
    mode()
    scene.render.image_settings.color_mode='RGB'
    scene.cycles.max_bounces=6;scene.cycles.diffuse_bounces=3;scene.cycles.glossy_bounces=3
    scene.cycles.sample_clamp_indirect=5.75
    scene.camera.data.sensor_fit='HORIZONTAL'
    editor.write('Studio_脸部近景 看眉眼。大纲搜索「眨眼」，选中 actor_眨眼 · 闭合量，在物体属性底部的自定义属性调节「闭眼」，0 为睁眼，1 为闭眼。\n03 窗边取还书 里用空格播放、拖动下方时间线。动作分件与原场景中的迎客角色和书完全独立。\n')
    import dusk,viewport
    dusk.setup(scene,'Gold')
    viewport.display_color(scene)
    editor.write('\nStudio_Glow 是黄铜灯光鲸投影，仅在母版中展示静态发光曲线，实时页由同一路径动态点亮。\n')
    editor.write('角色的实体查看色票不改变 F12 的原始顶点色。天区、海浪和舷窗透景建议在 Cycles 检查。\n')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.camera=scene.camera
            region=space.region_3d
            region.view_location=xyz((-.609,.818,-.458))
            region.view_rotation=scene.camera.rotation_euler.to_quaternion()
            region.view_perspective='CAMERA'
            region.view_camera_zoom=9
    scenes.apply(scene)
def proof(folder,which,width,samples):
    folder=Path(folder)
    folder.mkdir(exist_ok=True,parents=True)
    for n in which:
        outer=n in ['Island','Port','Panes']
        if bpy.data.scenes.get(scenes.OUTSIDE):
            sc=bpy.data.scenes[scenes.OUTSIDE if outer else scenes.INSIDE]
        else:
            sc=bpy.context.scene
            mode(outer)
        sc.render.resolution_x=width;sc.cycles.samples=samples
        sc.render.use_persistent_data=True
        sc.camera=bpy.data.objects['Studio_'+n]
        sc.render.resolution_y=round(width*(9/16 if n in ['Island','Camera','Panes'] else 760/1120))
        sc.render.filepath=str((folder/(n+'.png')).resolve())
        bpy.ops.render.render(write_still=True,scene=sc.name)
