"""原生分区工作台。使用同一组装树保存可编辑母工程、导出运行时和核对对象。"""
import sys, json, argparse, importlib.util, hashlib, struct
from pathlib import Path
from types import SimpleNamespace
sys.dont_write_bytecode=True
import bpy
from mathutils import Vector
STUDIO=Path(__file__).resolve().parent
BASE=STUDIO.parent
sys.path.insert(0,str(STUDIO))
import salon,dusk,scenes
sources={'desk':STUDIO,'bay':BASE/'art/studio','plush':BASE/'motion/studio','bed':BASE/'motion/studio','tower':BASE/'art/studio','coast':BASE/'art/studio','actor':BASE/'motion/studio','neck':BASE/'motion/studio','fringe':BASE/'portrait/fringe','eyes':BASE/'portrait/eyes'}
xyz=lambda x,y,z:(x,-z,y)
def options():
    parser=argparse.ArgumentParser()
    parser.add_argument('--layout',type=Path,required=True)
    parser.add_argument('--actor',type=Path,required=True)
    parser.add_argument('--zones',nargs='+',choices=sources,default=list(sources))
    parser.add_argument('--out',type=Path,default=STUDIO/'models')
    parser.add_argument('--review-take',type=Path)
    parser.add_argument('--frames',nargs='+',type=int,default=[])
    parser.add_argument('--reel-dir',type=Path)
    parser.add_argument('--iris',action='store_true')
    parser.add_argument('--blink',type=Path)
    parser.add_argument('--pack-record',type=Path)
    parser.add_argument('--reduce',type=Path)
    parser.add_argument('--reading',type=Path)
    parser.add_argument('--offset-pilot',type=Path)
    parser.add_argument('--save',type=Path)
    parser.add_argument('--release-scratch',action='store_true')
    parser.add_argument('--open',type=Path)
    parser.add_argument('--render',type=Path)
    parser.add_argument('--audit',type=Path)
    parser.add_argument('--check-views',type=Path)
    parser.add_argument('--portrait',type=Path)
    parser.add_argument('--proof',type=Path)
    parser.add_argument('--dusk',type=Path)
    parser.add_argument('--views',nargs='+',default=['Camera','Desk','Bed','Island'])
    parser.add_argument('--width',type=int,default=1120)
    parser.add_argument('--samples',type=int,default=24)
    parser.add_argument('--no-export',action='store_true')
    parser.add_argument('--portrait-only',nargs='+',choices=('eyes','fringe','prior'),default=['eyes','fringe'])
    parser.add_argument('--porthole',action='store_true')
    return parser.parse_args(sys.argv[sys.argv.index('--')+1:])
def make(zone,args):
    scene=bpy.context.scene
    group=bpy.data.collections.new(zone+'_Studio')
    scene.collection.children.link(group)
    view=bpy.context.view_layer
    view.active_layer_collection=view.layer_collection.children[group.name]
    parent=bpy.data.objects.new(zone+'_root',None)
    group.objects.link(parent)
    parent.empty_display_size=.1
    ns=SimpleNamespace(portrait=args.portrait_only,base=BASE,zone=zone,collection=group,root=parent,xyz=xyz,actor=args.actor,
        porthole=args.porthole,layout=json.loads(args.layout.read_text()))
    src=sources[zone]
    sys.path.insert(0,str(src))
    spec=importlib.util.spec_from_file_location('_studio_'+zone,str(src/(zone+'.py')))
    mod=importlib.util.module_from_spec(spec);sys.modules[spec.name]=mod
    spec.loader.exec_module(mod)
    mod.build(ns)
    sys.path.remove(str(src))
    if bpy.context.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
    for o in group.all_objects:
        if not o.parent and o!=parent:o.parent=parent
    view.update()
    print('已建造',zone,len(group.all_objects),'件',flush=True)
    return group
def export(zone,args):
    group=next(c for c in bpy.data.collections if c.name.startswith(zone+'_Studio'))
    args.out.mkdir(parents=True,exist_ok=True)
    file=args.out/(zone+'.glb')
    temp=args.out/(zone+'.partial.glb')
    bpy.ops.object.select_all(action='DESELECT')
    selected=[]
    for obj in group.all_objects:
        if obj.get('studioPreview',False) or obj.type in {'CAMERA','LIGHT'}:continue
        obj.select_set(True)
        selected.append(obj)
    bpy.context.view_layer.objects.active=bpy.data.objects[zone+'_root']
    if zone=='bed':dusk.transfer(True)
    result=bpy.ops.export_scene.gltf(filepath=str(temp),export_format='GLB',use_selection=True,
        export_yup=True,use_active_scene=True,export_apply=zone!='eyes',export_extras=True,export_texcoords=True,export_normals=True,
        export_animations=False,export_cameras=False,export_lights=False,export_image_format='AUTO')
    if zone=='bed':dusk.transfer(False)
    assert 'FINISHED' in result,result
    binary=temp.read_bytes()
    jslen=struct.unpack_from('<I',binary,12)[0]
    data=json.loads(binary[20:20+jslen])
    nodes={n['name']:n for n in data['nodes']}
    entries=[]
    for o in selected:
        item=nodes.get(o.name,{})
        entries.append(dict(name=o.name,parent=o.parent.name if o.parent else None,kind=o.type,mesh=item.get('mesh'),exported=bool(item)))
    missing=[e['name'] for e in entries if e['kind'] in ('MESH','CURVE','SURFACE','FONT') and e['mesh'] is None]
    if missing:raise RuntimeError('原生实物未进入导出网格 '+str(missing[:40]))
    total=sum(data['accessors'][p['indices']]['count']//3 for m in data['meshes'] for p in m['primitives'] if 'indices' in p)
    detail={'source':str((sources[zone]/(zone+'.py')).relative_to(BASE)),'zone':zone,'glbSHA256':hashlib.sha256(binary).hexdigest(),
        'bytes':len(binary),'meshes':len(data['meshes']),'triangles':total,'materials':[m['name'] for m in data.get('materials',[])],'objects':entries}
    (args.out/(zone+'.json')).write_text(json.dumps(detail,ensure_ascii=False,indent=1))
    temp.replace(file)
    print('已导出',zone,len(data['nodes']),'节点',total,'面',round(len(binary)/(1024**2),2),'MiB',flush=True)
def camera_light(args):
    scene=bpy.context.scene
    collection=bpy.data.collections.new('Studio_Camera_And_Lights')
    scene.collection.children.link(collection)
    scene.world=bpy.data.worlds.new('Evening_Sky')
    scene.world.use_nodes=True
    shade=scene.world.node_tree.nodes.get('Background')
    shade.inputs[0].default_value=(.43,.53,.72,1);shade.inputs[1].default_value=.52
    def place(name,data,p,target):
        o=bpy.data.objects.new(name,data);collection.objects.link(o)
        o.location=xyz(*p);o.rotation_euler=(Vector(xyz(*target))-o.location).to_track_quat('-Z','Y').to_euler()
        return o
    cam=bpy.data.cameras.new('Studio_Camera')
    cam.lens=28;cam.clip_start=.01
    pos,look=((.20,1.17,2.45),(-.28,.766,-1.03))
    cam.lens=19.2;cam.clip_end=250
    cam.passepartout_alpha=1.0
    if args.zones==['desk']:pos,look=((-1.04,1.01,.57),(-2.29,.51,-.24))
    if args.zones==['actor']:pos,look=((.02,1.045,2.42),(.5,.68,.1));cam.lens=34
    if args.zones==['actor'] and args.blink:pos,look=((.125,.855,1.12),(.503,.841,.19));cam.lens=44
    if args.zones==['bay']:
        pos,look=((.025,.882,-.578),(-.623,.336,-1.96));cam.lens=34
    scene.camera=place('Studio_Camera',cam,pos,look)
    for name,p,t,color,energy,size in [('Window',(.98,2.7,-3.65),(-1.3,.5,.54),(1,.69,.47),232,2.18),('Bounce',(.46,1.4,1),(-1.9,.68,-.42),(.87,.91,1),51,2.1),('Reader',(1.96,1.1,-.75),(1.91,.4,-.5),(1,.49,.2),5,.22)]:
        light=bpy.data.lights.new(name,'AREA')
        light.shape='DISK';light.size=size;light.color=(1,.903,.79) if args.zones==['bay'] and name=='Window' else color;light.energy=energy
        place('Studio_'+name,light,p,t)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type!='VIEW_3D':continue
            space=area.spaces.active
            space.camera=scene.camera
            space.clip_start=.008;space.clip_end=250
            space.overlay.show_overlays=False
            space.shading.type='SOLID'
            space.shading.color_type='TEXTURE'
            space.shading.light='STUDIO'
            space.shading.show_cavity=True;space.shading.cavity_type='BOTH'
            space.shading.show_object_outline=False
            region=space.region_3d
            region.view_location=xyz(*look)
            region.view_distance=3.5
            region.view_rotation=scene.camera.rotation_euler.to_quaternion()
            region.view_perspective='CAMERA'
            region.view_camera_zoom=18
    scene.render.engine='CYCLES';scene.cycles.device='CPU'
    scene.cycles.use_denoising=True;scene.cycles.samples=args.samples
    scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*760/1120);scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.filepath='//灯塔画室.png'
def audit(file):
    from bpy_extras.object_utils import world_to_camera_view
    sc=bpy.context.scene
    bpy.context.view_layer.update()
    views=[]
    for a in bpy.context.screen.areas:
        if a.type=='VIEW_3D':
            space=a.spaces.active
            views.append([space.region_3d.view_perspective,space.shading.type,space.shading.color_type,space.clip_start,space.clip_end])
    obj=[o for o in sc.objects if o.type in ['MESH','CURVE','FONT'] and not o.hide_render]
    box={}
    for name in ['actor_root','desk_Bench','desk_Projector','bay_Seat','plush_Companion','tower_root','bed_root']:
        o=sc.objects.get(name)
        if not o:continue
        pts=[world_to_camera_view(sc,sc.camera,m.matrix_world@Vector(p)) for m in o.children_recursive if m.type=='MESH' and not m.hide_render for p in m.bound_box]
        if pts:box[name]=[len(pts)//8,*[(min(q[i] for q in pts),max(q[i] for q in pts)) for i in range(3)]]
    images=[im for im in bpy.data.images if im.users and im.source=='FILE']
    missing=[im.name for im in images if not im.packed_file]
    data=dict(viewportColors=sum(bool(m.node_tree and m.node_tree.nodes.get('ViewportSwatch')) for m in bpy.data.materials),resolution=[sc.render.resolution_x,sc.render.resolution_y],engine=sc.render.engine,samples=sc.cycles.samples,camera=sc.camera.name,lights=sum(o.type=='LIGHT' for o in sc.objects),views=views,parts=len(obj),objects=len(sc.objects),zones=[c.name for c in sc.collection.children],materials=len(bpy.data.materials),images=len(images),unpacked=missing,box=box)
    if bpy.data.scenes.get(scenes.OUTSIDE):data['scenes']=scenes.verify(sc)
    file.write_text(json.dumps(data,indent=2,ensure_ascii=False))
    print('工程回读',data,flush=True)
    assert not missing and any(v[0]=='CAMERA' for v in views) and len(obj)>1
def main():
    args=options()
    if args.offset_pilot:
        import offsets
        bpy.ops.wm.read_factory_settings(use_empty=True)
        offsets.rehearse(args.offset_pilot)
        return
    if args.pack_record or args.reduce:
        import reading
        if args.reduce and (args.reduce/'pause').exists():raise RuntimeError('暂停分解，等候源变更')
        if args.reduce:reading.reduce_record(args.reduce)
        if args.pack_record:reading.pack(args.pack_record)
        return
    if args.open:bpy.ops.wm.open_mainfile(filepath=str(args.open.resolve()),load_ui=True)
    else:bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.scene.unit_settings.scale_length=1
    if args.open and not args.no_export:
        if bpy.data.scenes.get(scenes.OUTSIDE):salon.mode(True)
        ext=bpy.data.collections.get('coast_ExteriorSet')
        if ext:ext.hide_viewport=False
        bpy.context.view_layer.update()
    # 角色先入组，让 48 处骨架复核不必重复计算桌椅和海岛。
    for zone in sorted(args.zones,key=lambda zone:zone!='actor'):
        if args.open and zone in ('neck','eyes','fringe'):continue
        if not args.open:make(zone,args)
        if zone!='actor' and not args.no_export:export(zone,args)
        if zone in ('neck','eyes','fringe') and 'actor' in args.zones:
            coll=bpy.data.collections[zone+'_Studio']
            for obj in list(coll.all_objects):bpy.data.objects.remove(obj,do_unlink=True)
            for part in list(coll.children_recursive)[::-1]:bpy.data.collections.remove(part)
            bpy.data.collections.remove(coll)
    if not args.open:
        camera_light(args)
        if 'actor' in args.zones and 'eyes' in args.portrait_only:
            import expressive
            expressive.install(bpy.context.scene)
        if 'coast' in args.zones and 'tower' in args.zones and 'actor' in args.zones:salon.install(bpy.context.scene)
    elif 'coast' in args.zones:salon.mode()
    bpy.ops.object.select_all(action='DESELECT')
    if args.iris:
        import iris
        iris.install(bpy.context.scene)
    if args.reading:
        import reading
        reading.build(bpy.context.scene,args.reading)
    if args.save:
        if args.release_scratch:
            import shutil
            # 仅在容量紧张且明确指定时，释放刚完成组装的本次可重建缓存。
            directory=args.reading.resolve()
            assert directory.parent.parent==Path('/private/tmp') and directory.parent.name.startswith('atelier-live.') and directory.name=='time'
            actual=json.loads((directory/'make.json').read_text())
            verified=json.loads((directory/'comparison.json').read_text())
            assert actual['n']==verified['n']==949 and len(actual['parts'])==len(verified['checks'])==62
            assert len(verified['picks'])==107 and all((directory/f'{i}.ref').is_file() for i in range(62))
            assert len(actual['support']['pieces'])==51 and max(k['errorMM'] for k in actual['support']['pieces'])<.071
            if shutil.disk_usage(directory).free<535*1024**2:
                print('本次 62 条形态已组装，释放可重建的临时 NPZ，保留全量摘要、原始抽帧和全部核验数据',flush=True)
                for i in range(62):
                    f=directory/f'{i}.npz'
                    assert not f.is_symlink() and f.is_file()
                    f.unlink()
            assert shutil.disk_usage(directory).free>455*1024**2,'可用容量不足，未开始写入母本'
        bpy.ops.file.pack_all()
        p=args.save.resolve();partial=p.with_name(p.stem+'.partial.blend')
        bpy.ops.wm.save_as_mainfile(filepath=str(partial),compress=True)
        partial.replace(p)
    if args.blink:
        import expressive
        expressive.verify(bpy.context.scene,args.blink,args.width,args.samples)
    if args.review_take:
        import reading
        reading.inspect(bpy.context.scene,args.review_take,args.frames,args.width,args.samples,args.reel_dir)
    if args.portrait:
        sys.path.insert(0,str(sources['actor']))
        from inspect_body import inspect
        inspect(bpy.context.scene,args.portrait)
    if args.audit:
        audit(args.audit)
    if args.check_views:scenes.reopen(args.check_views)
    if args.dusk:
        dusk.proof(bpy.context.scene,args.dusk,args.views,args.width,args.samples)
    if args.proof:
        if bpy.data.scenes.get(scenes.OUTSIDE):
            args.proof.mkdir(exist_ok=True,parents=True)
            dusk.verify(bpy.context.scene,args.proof)
            dusk.shoes(bpy.context.scene,args.proof)
        salon.proof(args.proof,args.views,args.width,args.samples)
    if args.render:
        bpy.context.scene.render.filepath=str(args.render.resolve())
        bpy.ops.render.render(write_still=True)
if __name__=='__main__':main()
