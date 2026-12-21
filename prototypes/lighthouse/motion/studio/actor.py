"""把原 H3.5 母体装进编辑场景。保持原骨、手指、表情键、顶点色和动画，对齐生活版抬手时刻。"""
from pathlib import Path
from math import pi,hypot
import bpy,json
from mathutils import Vector,Matrix
from textile import Atelier,ease
from neck import skin,backing,RINGS,SEG
from smile import greeting
from threads import dress_greeting

N=Matrix.Rotation(pi/2,4,'X')
def basis(src):
    return N@Matrix([src[i:i+4] for i in range(0,16,4)])@N.inverted()

def brush(obj,key):
    # 原版批准的梳发曲线与小屋头发模块同尺度，以独立形态键保存，随时可归零。
    if key not in ('00','01','03','04','07','09','11','14','15','33','34'):return
    if not obj.data.shape_keys:obj.shape_key_add(name='Basis',from_mix=False)
    name='灯塔 · 收腰' if key in ('33','34') else '灯塔 · 收领' if key=='09' else '灯塔 · 梳理'
    strand=obj.shape_key_add(name=name,from_mix=False)
    for pt in strand.data:
        x,z,y=pt.co*200
        z=-z
        dx,dy,dz=0,0,0
        a=abs(x);side=1 if x>0 else -1
        if key in ('33','34'):
            pull=ease((-y-78)/18)*ease((a-81)/23)
            dx=-5.4*side*pull
            dz=-.97*pull
        elif key=='09':
            if y<53.2 and a<42 and 116<z<159.8:
                k=ease((53.2-y)/8)
                dx=-x*.17*k;dy=7*k;dz=-14.8*k
        elif key in ('03','07'):
            if a<=100 or y>=194:continue
            dz-=66*ease((a-95)/42)*ease((78-y)/84)
            cheek=ease((a-100)/43)*ease((194-y)/45)*ease((y+19)/96)
            dx=side*6*cheek
            dy=4*cheek
        elif key in ('11','14'):
            mid=ease((148-y)/185)*ease((y+151)/87)
            route=246+130*ease((125-y)/201)
            dx=side*mid*(18+12*side+.45*(route-a))
            dz=mid*(-6-4*side-.5*(z-.84*y-1))
        elif key=='15':
            r=hypot(x-17,y-592)
            k=.24*(101/max(1,r)-1)*ease((y-488)/66)
            dx=(x-17)*k;dy=(y-592)*k
        else:
            waist=ease((168-y)/172)*ease((y+201)/170)
            end=ease((-y-107)/95)*ease((y+405)/117)
            gap=ease((a-315)/57)
            tuck=24+7*side+13*ease((a-283)/52)
            dx=side*ease((a-122)/145)*((32*gap-22)*end-tuck*waist)
            dy=end*(gap-.5)*10
            edge=ease((-(y+dy)/200-.55)/1.38)
            dx+=(x+dx)*.092*edge;dy+=60*edge;dz-=18*edge
        pt.co+=Vector((dx,-dz,dy))/200
    strand.value=1

def eye_white(obj):
    # 原眼片外围在轮廓内折返，背后薄层保有第二道虹膜。只把内凹处的重复眼圈收回眼白。
    mesh=obj.data
    if not mesh.color_attributes:return
    attr=mesh.color_attributes[0]
    for i,c in enumerate(attr.data):
        j=i if attr.domain=='POINT' else mesh.loops[i].vertex_index
        x,z,y=mesh.vertices[j].co
        x=abs(x)
        t=ease((x-.485)/.037)*ease((1.124-.52*(x-.55)+.085*(y-.8)+z)/.011)
        if t<=0:continue
        c.color=tuple(a+(b-a)*t for a,b in zip(c.color,(.962,.904,.887,1)))

def import_rig(ctx,w):
    before=set(bpy.data.objects)
    animations=set(bpy.data.actions)
    props=bpy.ops.import_scene.gltf.get_rna_type().properties
    args=dict(filepath=str(ctx.actor),merge_vertices=False,bone_heuristic='BLENDER',disable_bone_shape=True,import_pack_images=True,
              import_select_created_objects=True,import_scene_as_collection=False)
    result=bpy.ops.import_scene.gltf(**{k:v for k,v in args.items() if k in props})
    if 'FINISHED' not in result:raise ValueError('未能导入原始角色')
    created=set(bpy.data.objects)-before
    # 导入器在 bpy.data.objects 另建了一种离场的骨骼操控形，用于姿态模式的手柄。
    # 禁止将无集合的手柄强行加入场景，否则实体白球会落在胸、颈和蝴蝶结之间。
    guides={bone.custom_shape for arm in created if arm.type=='ARMATURE' for bone in arm.pose.bones if bone.custom_shape}
    objects={o for o in created if o.users_collection and o not in guides}
    print('角色附属的非渲染手柄',sorted(o.name for o in created-objects),flush=True)
    if any(o.name.startswith('Icosphere') for o in objects):raise ValueError('导入器的骨骼手柄已误入前景')
    for o in guides:o.hide_render=True
    # 原挂件的看平板道具不在灯塔出场，仅移除本次导入的附属物。
    tablet=next((o for o in objects if o.name=='Tablet'),None)
    if tablet:
        aux=set(tablet.children_recursive)|{tablet}
        objects-=aux
        for obj in aux:bpy.data.objects.remove(obj,do_unlink=True)
    for anim in set(bpy.data.actions)-animations:
        anim.use_fake_user=True
        anim.name='actor_'+anim.name
    for obj in objects:
        if obj.animation_data:obj.animation_data_clear()
        key=obj.name[:2]
        if obj.type=='MESH':
            if key in ('36','37'):eye_white(obj)
            keys=obj.data.shape_keys
            if keys:
                keys.animation_data_clear()
                for block in list(keys.key_blocks)[1:]:
                    block.value={'扬起嘴角':.84,'看平板':.018}.get(block.name,0.)
            brush(obj,key)
        w.section('Armature' if obj.type=='ARMATURE' else 'Costume' if key.isnumeric() else 'Portrait')
        if w.col not in obj.users_collection:w.col.objects.link(obj)
        for src in tuple(obj.users_collection):
            if src!=w.col:src.objects.unlink(obj)
        obj.name='actor_'+obj.name
    rig=next(o for o in objects if o.type=='ARMATURE')
    top=[o for o in objects if o.parent not in objects]
    return rig,top

def collar(w,arm):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active=arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    try:
        bones=arm.data.edit_bones
        h=bones['Head']
        n=bones.new('Nape')
        n.head=h.head.copy()-Vector((0,0,.217))
        n.tail=h.head.copy()
        n.use_connect=False
        n.parent=bones['Spine']
        h.use_connect=False;h.parent=n
    finally:bpy.ops.object.mode_set(mode='OBJECT')
    w.section('Collar')
    collar=skin(w,arm,5)
    joints=[collar.vertex_groups.new(name=k) for k in ('Spine','Head')]
    for i,row in enumerate(RINGS):
        block=list(range(i*SEG,(i+1)*SEG))
        joints[0].add(block,1-row[4],'REPLACE')
        joints[1].add(block,row[4],'REPLACE')
    deformer=collar.modifiers.new('灯塔 · 颈肩联动','ARMATURE')
    deformer.object=arm
    interlining=backing(w,arm,5)
    zone=interlining.vertex_groups.new(name='Spine')
    zone.add(list(range(len(interlining.data.vertices))),1.,'REPLACE')
    interlining.modifiers.new('前襟里布','ARMATURE').object=arm

def build(ctx):
    w=Atelier(ctx)
    w.section('Greeting')
    podium=w.node('Greeting')
    pose=json.loads(Path(__file__).with_name('greeting.json').read_text())
    arm,tops=import_rig(ctx,w)
    collar(w,arm)
    import sys,importlib
    for section in ('eyes','fringe'):
        if section not in ctx.portrait:continue
        folder=str(ctx.base/'portrait'/section)
        sys.path.insert(0,folder)
        try:importlib.import_module(section).build(ctx,arm)
        finally:sys.path.remove(folder)
    greeting(w,arm)
    dress_greeting(w)
    view=bpy.context.view_layer
    view.update()
    rest=arm.matrix_world.copy()
    for bone in arm.pose.bones:bone.matrix_basis=Matrix.Identity(4)
    view.update()
    # 将父关节先摆好再解子关节，不烘焙三角面，不改变原角色的绑定姿势。
    for bone in sorted(arm.pose.bones,key=lambda b:len(b.parent_recursive)):
        delta=pose['delta'].get(bone.name.replace('.',''))
        if delta is None:continue
        bone.matrix=rest.inverted()@basis(delta)@rest@bone.bone.matrix_local
        view.update()
    for o in tops:o.parent=podium
    podium.matrix_local=basis(pose['root'])
    view.update()
    rigmap={b.name.replace('.',''):b for b in arm.pose.bones}
    errors={k:1000*((arm.matrix_world@rigmap[k].head)-Vector(ctx.xyz(*p))).length
            for k,p in pose['world'].items() if k in rigmap}
    print('角色定位 核对骨位',len(errors),'最大毫米',sorted(errors.items(),key=lambda x:-x[1])[:4],flush=True)
    if len(errors)!=48 or max(errors.values())>.5:raise ValueError('角色姿势与源动画未对齐')
    podium['greetFrame']=round(60*pose['time'])
    podium['greetFPS']=60
