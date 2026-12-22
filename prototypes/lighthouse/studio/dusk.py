"""主片位置与夕阳校色。方向以卧室到窗湾的米制轴描述，太阳与海港同方位。"""
import bpy
from mathutils import Vector
import json
from pathlib import Path
from math import atan,tan,sin,cos,sqrt,pi
def B(p):return Vector((p[0],-p[2],p[1]))
def place(label,p,t=None):
    o=bpy.data.objects['Studio_'+label]
    o.location=B(p)
    if t is not None:o.rotation_euler=(B(t)-o.location).to_track_quat('-Z','Y').to_euler()
    return o
def area(name,p,t,energy,size,color):
    o=bpy.data.objects.get('Studio_'+name)
    if not o:
        light=bpy.data.lights.new('Studio_'+name,'AREA')
        o=bpy.data.objects.new('Studio_'+name,light)
        bpy.data.collections['Studio_Camera_And_Lights'].objects.link(o)
        light.shape='DISK'
    place(name,p,t)
    o.data.energy=energy
    o.data.size=size
    o.data.color=color
def setup(scene,key):
    # 在同一镜头比较三组测光，调整主照度、蓝色漫反射、暖色散射和光源角半径。
    sun,fill,warm,haze,alpha,exposure={
        'Rose':(12,19.1,96,7.95,.021,-.53),
        'Gold':(17.91,14,80,8.1,.013,-.517),
        'Violet':(7.55,11.75,28,19.2,.009,-.83)
    }[key]
    import projected
    projected.install(scene)
    contact(scene)
    cam=place('Camera',(-.795,.873,2.436),(-.609,.818,-.458))
    cam.data.lens=17.32
    sun_geometry=scene.objects.get("coast_Sun")
    if sun_geometry:
        sun_geometry.scale=(.647,.647,.647)
    scene.camera=cam
    scene.render.resolution_y=round(scene.render.resolution_x*9/16)
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=exposure
    shade=scene.world.node_tree.nodes.get('Background')
    shade.inputs[0].default_value=(.263,.368,.674,1);shade.inputs[1].default_value=.33
    # 太阳方位保留。以塔楼外伸的弧窗照出前景窗棂，窗玻璃保留微反射且不投暗片。
    direct=place('Sun',(1.071,1.666,-6.164),(0,0,0)).data
    direct.energy=sun;direct.color=(1,.493,.164);direct.angle=alpha
    light=place('Window',(.57,1.85,-3.85),(-.38,.576,.12)).data
    light.energy=warm;light.size=2.87;light.color=(1,.638,.46)
    light=place('Bounce',(-.432,1.57,1.238),(.513,.729,.242)).data
    light.energy=fill;light.size=2.08;light.color=(.458,.559,1)
    light=place('Sky',(-.664,2.036,-.677)).data
    light.energy=haze;light.color=(.432,.517,1);light.shadow_soft_size=.74
    light=place('Amber',(-2.079,.809,-.768)).data
    light.energy=6.572;light.color=(1,.412,.097);light.shadow_soft_size=.11
    for k,intensity in [('Reader',2.52),('Entry',3.31),('Reading',2.45)]:
        bpy.data.objects['Studio_'+k].data.energy=intensity
    rim,seats,shelf,front={
       'Rose':(10.5,18,4.8,2.13),
       'Gold':(16.8,23.6,5.9,1.38),
       'Violet':(21.48,33,3.3,1.43)
    }[key]
    area('KeyEdge',(-.098,1.422,-.184),(.509,.941,.094),rim,.284,(1,.435,.109))
    area('Clerestory',(-.383,1.01,-.449),(-.451,2.62,-.18),seats,1.566,(.365,.437,1))
    area('Leaves',(-2.033,1.385,-.016),(-2.257,.97,.111),shelf,.82,(1,.648,.382))
    area('Skin',(.208,.719,.63),(.47,.908,.1),front,.657,(1,.535,.265))
    # 海湾黄昏视角下的近地回弹受舱壁阻隔，底部地毯保留真实遮蔽。
    area('BlueWall',(1.038,1.715,.64),(2.12,.72,.11),7.41,1.068,(.402,.502,1))
    # 低位反射的色温来自暖木地板。
    area('OakLight',(-.318,.281,.416),(.487,.861,.149),3.39,.71,(1,.472,.214))
    area('LanternGlow',(-2.176,.914,-.612),(-2.415,1.215,-.672),3.81,.44,(1,.351,.071))
    area('WindowEdge',(-1.968,1.812,-1.374),(-2.134,2.214,-1.42),1.64,.486,(1,.484,.139))
    hot=scene.objects.get('desk_Hot')
    if hot:hot.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=41.
    scene.camera.data.sensor_fit='HORIZONTAL'
    bpy.context.view_layer.update()
def verify(scene,folder):
    # 沿日光入射方向真实追踪遮挡面，包含窗、墙、室外支架等。
    out={}
    graph=bpy.context.evaluated_depsgraph_get()
    ray=(bpy.data.objects['Studio_Sun'].matrix_world.to_quaternion()@Vector([0,0,1])).normalized()
    for origin in [(-.52,.035,.21),(.19,.041,.33),(.50,.082,.143),(.53,1.121,.10),(-1.03,.026,.617),(-.018,.053,.936),'camera']:
        a=scene.camera.matrix_world.translation.copy() if origin=='camera' else B(origin)
        d=(Vector((18.48,106.4,5.18))-a).normalized() if origin=='camera' else ray
        hits=[]
        for _ in range(16):
            hit,pt,n,i,o,m=scene.ray_cast(graph,a,d,distance=126)
            if not hit:break
            hits.append([o.name,tuple(round(v,3) for v in pt),o.visible_shadow, o.hide_render])
            a=pt+d*.001
        out[str(origin)]=hits
    Path(folder,'光路.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
    print('光路',[(origin,[x[0] for x in hits][:4]) for origin,hits in out.items()],flush=True)
def proof(scene,folder,which,width,samples):
    folder.mkdir(exist_ok=True,parents=True)
    scene.render.resolution_x=width;scene.cycles.samples=samples
    scene.render.use_persistent_data=True
    for k in which:
        setup(scene,k)
        verify(scene,folder)
        if k==which[0]:shoes(scene,folder)
        scene.render.filepath=str(folder/(k+'.png'))
        bpy.ops.render.render(write_still=True)
def shoes(scene,folder):
    from mathutils.bvhtree import BVHTree
    graph=bpy.context.evaluated_depsgraph_get()
    source=bpy.data.objects['bed_Carpet']
    pad=next(o for o in source.children_recursive if o.name.startswith('bed_Loops')).evaluated_get(graph)
    net=BVHTree.FromPolygons([pad.matrix_world@v.co for v in pad.data.vertices],[p.vertices[:] for p in pad.data.polygons])
    actors=[]
    for obj in scene.objects:
        if obj.type!='MESH' or not obj.name.startswith('actor_'):continue
        ev=obj.evaluated_get(graph)
        actors.append([obj.name,obj.visible_shadow,obj.hide_render])
    stats={}
    for o in [e for e in scene.objects if e.name.startswith(('actor_28','actor_29'))]:
        ev=o.evaluated_get(graph)
        points=[ev.matrix_world@v.co for v in ev.data.vertices]
        under=[]
        for p in points:
            surf=net.ray_cast(p+Vector((0,0,.24)),Vector((0,0,-1)),1)[0]
            if surf is not None:under.append((1000*(p.z-surf.z),p))
        low=min(under,key=lambda q:q[0])
        stats[o.name]={'minMM':round(low[0],3),'actual':tuple(low[1]),'total':len(under),'near1mm':sum(abs(a)<=1 for a,p in under),'near4mm':sum(abs(a)<=4 for a,p in under)}
    ray=(bpy.data.objects['Studio_Sun'].matrix_world.to_quaternion()@Vector([0,0,1])).normalized()
    grid={}
    for xi in range(-2,29):
        for yi in range(-11,66):
            pt=B((xi*.025,.009,yi*.025))
            hit,q,n,i,o,m=scene.ray_cast(graph,pt,ray,distance=5)
            if hit and o.name.startswith('actor_') and o.visible_shadow and not o.hide_render:grid[(xi,yi)]=o.name
    print('鞋底',stats,'遮光采样',len(grid),flush=True)
    summary=dict(feet=stats,mat=pad.data.materials[0].name,actorVisibility=actors,shadowCount=len(grid),shadowStepMM=25,actorShadows=[[i,j,v] for (i,j),v in grid.items()])
    folder.mkdir(exist_ok=True,parents=True)
    (folder/'鞋毯.json').write_text(json.dumps(summary,indent=1,ensure_ascii=False))
def contact(scene):
    # 只把真实 AO 接到毯纹上。导出交换文件时绕开此项，交互版依赖活的鞋底投影。
    mat=scene.objects['bed_Loops'].data.materials[0]
    nt=mat.node_tree
    if nt.nodes.get('WeaveOcclusion'):return
    base=nt.nodes['Principled BSDF'].inputs['Base Color']
    original=base.links[0].from_socket
    occ=nt.nodes.new('ShaderNodeAmbientOcclusion');occ.samples=24
    occ.inputs['Distance'].default_value=.41
    occ.location=(-946,-311)
    power=nt.nodes.new('ShaderNodeMath');power.operation='POWER'
    power.inputs[1].default_value=3.49;power.location=(-617,-242)
    nt.links.new(occ.outputs['AO'],power.inputs[0])
    factor=nt.nodes.new('ShaderNodeMixRGB');factor.name='WeaveOcclusion'
    factor.blend_type='MULTIPLY'
    factor.inputs[0].default_value=1
    factor.location=(-335,162)
    nt.links.new(original,factor.inputs[1]);nt.links.new(power.outputs[0],factor.inputs[2])
    nt.links.new(factor.outputs[0],base)
    nt.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.125
    nt.nodes.active=original.node
def transfer(exchange):
    rug=bpy.data.objects.get('bed_Loops')
    if not rug:return
    nt=rug.data.materials[0].node_tree
    node=nt.nodes.get('WeaveOcclusion')
    if node:
        nt.links.new(node.inputs[1].links[0].from_socket if exchange else node.outputs[0],
                     nt.nodes['Principled BSDF'].inputs['Base Color'])
