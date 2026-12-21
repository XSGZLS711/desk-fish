"""所有眼弧和睫根共用同一闭合参数。只有 Blender 原生驱动与一次多项式，无 Python 表达式。"""
import bpy, json, numpy as np
CTRL='actor_眨眼 · 闭合量'
PROP='闭眼'
def install(sc):
    col=bpy.data.collections['actor_神态']
    ctrl=bpy.data.objects.new(CTRL,None)
    col.objects.link(ctrl)
    ctrl[PROP]=0.
    ctrl.id_properties_ui(PROP).update(default=0.,min=0.,max=1.,description='0 睁开，1 闭合。统一控制眼眶、虹膜、面颊和睫弧。')
    ctrl.empty_display_type='CIRCLE';ctrl.empty_display_size=.042
    ctrl.location=(.511,-.192,1.438)
    assert len([o for o in col.objects if o.type=='MESH'])==6
    for ob in col.objects:
        if ob.type!='MESH':continue
        keys=ob.data.shape_keys
        for name in ('Blink','Smile'):
            block=keys.key_blocks[name]
            fc=block.driver_add('value')
            fc.driver.type='AVERAGE'
            x=fc.driver.variables.new()
            x.name='Close'
            x.type='SINGLE_PROP'
            x.targets[0].id=ctrl
            x.targets[0].data_path='["'+PROP+'"]'
            if name=='Smile':
                m=fc.modifiers.new('GENERATOR')
                m.mode='POLYNOMIAL';m.poly_order=1
                m.coefficients=(.54,-.54)
    bpy.context.view_layer.update()
def verify(scene,path,width,samples):
    ctrl=scene.objects[CTRL]
    path.mkdir(parents=True,exist_ok=True)
    camera=scene.camera
    dst=scene.objects.get('Studio_脸部近景') or camera
    scene.camera=dst
    if dst==camera and width:
        from mathutils import Vector
        dst.location=(.125,-1.12,.855);dst.data.lens=44
        dst.rotation_euler=(Vector((.503,-.19,.841))-dst.location).to_track_quat('-Z','Y').to_euler()
    records=[]
    for v in [0.,.50,1.,0.]:
        ctrl[PROP]=v;ctrl.update_tag()
        bpy.context.view_layer.update()
        dg=bpy.context.evaluated_depsgraph_get()
        metrics={}
        for ob in (bpy.data.collections['actor_神态'].objects):
            if ob.type!='MESH':continue
            blocks=ob.data.shape_keys.key_blocks
            w=[blocks[k].value for k in ('Blink','Smile')]
            assert abs(w[0]-v)<1e-5 and abs(w[1]-.54*(1-v))<1e-5,(ob.name,v,w)
            sample={'weights':w}
            if ob.name.startswith('actor_09 ') and ob.modifiers.get('眼睑 · 实体色票'):
                import crease
                sample['crease']=crease.verify(ob,ob.evaluated_get(dg),v*.942)
            if ob.name in ('actor_Left','actor_Right'):
                q=ob.evaluated_get(dg)
                p=np.empty((len(q.data.vertices),3),'f');q.data.vertices.foreach_get('co',p.ravel())
                polys=np.empty(len(q.data.polygons),'f')
                q.data.polygons.foreach_get('area',polys)
                import iris
                sample['uv']=iris.inspect(ob)
                print('坐标',v,ob.name,sample['uv'],flush=True)
                sample['area_mm2']=float(np.sum(polys)*q.matrix_world.to_scale()[0]**2*1e6)
                if v==1:assert sample['area_mm2']<.003,sample
            metrics[ob.name]=sample
        records.append(metrics)
        if not width or len(records)>3:continue
        scene.render.resolution_x=width;scene.render.resolution_y=round(width*.748)
        scene.cycles.samples=samples
        scene.render.filepath=str((path/('眼睑-%02d.png'%int(v*10))).resolve())
        bpy.ops.render.render(write_still=True,scene=scene.name)
    scene.camera=camera
    (path/'闭合回读.json').write_text(json.dumps(records,indent=2,ensure_ascii=False))
    print('眼睑面积',[(m['actor_Left']['area_mm2'],m['actor_Right']['area_mm2']) for m in records])
