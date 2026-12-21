"""窗边动作。读取受控互动的书和身体采样，生成可离线拖动的原生形态键与关键帧。"""
import bpy, numpy as np, json, time
from mathutils import Matrix,Vector
from pathlib import Path
from salon import xyz
import viewport,scenes,softseat,offsets
READ='03 窗边取还书'
def node(col,name,data=None):
    ob=bpy.data.objects.new(name,data)
    col.objects.link(ob)
    return ob
def curve(ob,path,values,idx=-1):
    # 直接建立原生曲线。逐样本线性插值，禁止手柄在相邻帧间过冲。
    ad=ob.animation_data_create()
    if not ad.action:
        ad.action=bpy.data.actions.new('窗边 · '+ob.name)
        ad.action_slot=ad.action.slots.new(ob.id_type,ob.name)
        strip=ad.action.layers.new('动作').strips.new(type='KEYFRAME')
        strip.channelbag(ad.action_slot,ensure=True)
    bag=ad.action.layers[0].strips[0].channelbag(ad.action_slot)
    fc=bag.fcurves.new(data_path=path,index=max(0,idx))
    pts=fc.keyframe_points
    pts.add(len(values))
    pts.foreach_set('co',np.column_stack((np.arange(1,1+len(values)),values)).astype('f').ravel())
    kind=bpy.types.Keyframe.bl_rna.properties['interpolation'].enum_items['LINEAR'].value
    pts.foreach_set('interpolation',np.full(len(values),kind,'i'))
    fc.update()
    if len(values)>120:
        # Blender 5.2 采样区间排除终点。把结束点设在最后一格之后，避免末帧复用倒数第二格。
        fc.convert_to_samples(start=1,end=len(values)+1)
        assert len(fc.sampled_points)==len(values)
        assert abs(fc.evaluate(len(values))-values[-1])<4e-6,(path,idx)
def moves(obj,track,label):
    obj.rotation_mode='QUATERNION'
    frames=[]
    for t in track:
        a=t[label]
        loc,q,s=Matrix([a[i:i+4] for i in range(0,16,4)]).decompose()
        if frames and sum(x*y for x,y in zip(frames[-1][1],q))<0:q.negate()
        frames.append((loc,q,s))
    for j,k in enumerate(('location','rotation_quaternion','scale')):
        for a in range(4 if j==1 else 3):curve(obj,k,[f[j][a] for f in frames],a)
def replay_face(room,col,seq):
    # 头部、睫弧、颊线和刘海以原生形态键复用，完全不牵动原场景。
    head=node(col,'reader_头骨')
    moves(head,seq,'head')
    result=[]
    for o in room.objects:
        if o.type!='MESH' or not o.name.startswith(('actor_09 ','actor_Fringe_','actor_Left','actor_Right','actor_Violet','actor_Ink','actor_Line','actor_Smile')):continue
        mesh=o.data.copy()
        v=node(col,'reader_'+o.name[6:],mesh)
        v.parent=head
        keys=mesh.shape_keys
        if keys:
            keys.animation_data_clear()
            for key in list(keys.key_blocks)[1:]:
                if key.name in seq[0]['weights']:
                    curve(keys,key.path_from_id('value'),[f['weights'][key.name] for f in seq])
                else:key.value=.041
        if o.name.startswith('actor_09 '):
            import crease
            if mesh.uv_layers.get(crease.ACTIVE):crease.install(v,seq,curve)
        if o.name in ('actor_Left','actor_Right'):
            import iris
            iris.apply(v,1 if o.name.endswith('Left') else -1,seq,curve)
        result.append(v.name)
    assert len(result)>=30 and any('Smile' in i for i in result),result
    return result
def opaque():
    m=bpy.data.materials.new('reader_Porcelain');m.use_nodes=True
    bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    c=m.node_tree.nodes.new('ShaderNodeVertexColor')
    c.location=(-352,173);c.layer_name='织色'
    for k in ['Base Color','Emission Color']:m.node_tree.links.new(c.outputs['Color'],bs.inputs[k])
    bs.inputs['Emission Strength'].default_value=.09
    bs.inputs['Specular IOR Level'].default_value=.215
    bs.inputs['Roughness'].default_value=.64
    return m
def reduce_shapes(data,limit=.000009):
    # 求时域协方差的特征向量。按顶点误差截断，手指与页角不能被整帧平均值掩盖。
    base=data[0]
    if len(data)==1:return [],[],0.
    A=data.astype('d')-base
    if np.max(np.abs(A))<limit*.3:return [],[],float(np.max(np.linalg.norm(A.reshape(-1,3),axis=1)))
    val,Q=np.linalg.eigh(A@A.T)
    idx=np.flatnonzero(val>1e-15)[::-1]
    val=val[idx];Q=Q[:,idx]
    n=max(1,int(np.count_nonzero(val>limit**2*data.shape[1]*.033)))
    while True:
        u=Q[:,:n];scale=np.max(np.abs(u),axis=0)
        # 正负权重同一个基，整个系数范围不超过 1。
        weights=(u/scale).astype('f')
        shapes=((u*scale).T@A+base).astype('f')
        err=data-(base+weights@(shapes-base))
        worst=float(np.sqrt(np.max(np.sum(err.reshape(-1,3)**2,axis=1))))
        if worst<limit or n>=len(idx):return shapes,weights,worst
        n=min(len(idx),n+max(3,n//6))
def limit_of(name):
    # 大片长发使用 0.12 mm 的容许偏差；手臂、书和锁骨仍使用 9 μm。
    if name[:2] in ('00','01','04','11','14','22','游丝'):return .00012
    if name[:2] in ('02','05','06','24'):return .000028
    return .000009
def reduce_record(path):
    # 不构建小屋，只对当前临时目录中的动作点列做数值分解；保存紧凑结果，便于独立复测。
    import hashlib
    t0=time.monotonic()
    data=json.loads((path/'take.json').read_text())
    for item in data['objects']:
        idx=item['i'];src=path/f'{idx}.xyz';dst=path/f'{idx}.npz'
        if not src.exists() and dst.exists() and (path/f'{idx}.ref').is_file():continue
        v=np.fromfile(src,'f').reshape(-1,3*item['n'])
        sha=hashlib.sha256(v).hexdigest()
        limit=limit_of(item['name'])
        if dst.is_file():
            with np.load(dst,allow_pickle=False) as values:
                if str(values['sha'])==sha and float(values.get('limit',.000009))==limit:continue
        extra={}
        if len(v)>240 and item['name'][:2] in ('00','01','02','04','05','06','11','14','24','游丝'):
            shapes,weights,err,table,step=offsets.codebook(v,limit)
            extra=dict(table=table,step=step)
        else:shapes,weights,err=reduce_shapes(v,limit)
        if err>limit:raise ArithmeticError((idx,err))
        np.savez_compressed(dst,sha=sha,shapes=shapes,weights=weights,err=err,limit=limit,**extra)
        print('分解',idx,item['name'],len(shapes),'误差',round(1000*err,6),'毫米',round(time.monotonic()-t0,2),flush=True)
def pack(path):
    # 先逐点校验所有原始帧，再存一份独立的、覆盖运动节点的原始采样。原始缓存不在本函数清理。
    import hashlib
    data=json.loads((path/'take.json').read_text())
    n=len(data['track'])
    picks=sorted(set([0,n-1]+list(range(0,n,13))+[round(t*30) for t in [2.4,4.44,5.26,5.83,6.41,6.78,6.95,7.29,7.61,8.34,9.35,12.8,16.06,18.1,18.45,18.65,18.8,18.98,19.24,20.,21.4,22.1,22.33,22.64,23.13,24.1,24.4,24.78,25.12,25.35,25.60,26.14,27.,28.,30.,31.4] if round(t*30)<n]))
    result=dict(n=n,picks=picks,checks=[])
    for rec in data['objects']:
        i=rec['i']
        f=path/f'{i}.xyz'
        if not f.exists():
            row=json.loads((path/'comparison.json').read_text())['checks'][i]
            assert hashlib.sha256((path/f'{i}.ref').read_bytes()).hexdigest()==row['ref']
            result['checks'].append(row)
            continue
        raw=np.memmap(f,'f',mode='r').reshape(-1,3*rec['n'])
        sha=hashlib.sha256(raw).hexdigest()
        with np.load(path/f'{i}.npz',allow_pickle=False) as a:
            assert sha==str(a['sha'])
            facets,weights=a['shapes'],a['weights']
            table,step=(a['table'],float(a['step'])) if 'table' in a else (None,0.)
            if len(facets):
                delta=facets-raw[0]
                err=0.
                for j in range(0,len(raw),128):
                    diff=raw[j:j+128]-(raw[0]+weights[j:j+128]@delta)
                    if table is not None:
                        correction=(table[j:j+128].astype('f')-128)*step
                        diff-=correction.reshape(diff.shape)
                    err=max(err,float(np.linalg.norm(diff.reshape(-1,3),axis=1).max()))
            else:err=float(np.linalg.norm((raw-raw[0]).reshape(-1,3),axis=1).max())
        assert err<limit_of(rec['name'])+.000002,(i,err)
        sample=raw[picks] if len(raw)>1 else raw
        out=path/f'{i}.ref'
        sample.tofile(out)
        digest=hashlib.sha256(out.read_bytes()).hexdigest()
        assert digest==hashlib.sha256(sample).hexdigest()
        result['checks'].append(dict(i=i,name=rec['name'],sha=sha,ref=digest,extra=len(raw)-len(sample),n=rec['n'],errorMM=1000*err,rank=len(facets),stepMM=step*1000))
    (path/'comparison.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print('原始点列复测',n,'帧',len(picks),'取样',max(k['errorMM'] for k in result['checks']),'mm',flush=True)
def raw_file(path,i):
    f=path/f'{i}.xyz'
    return f if f.is_file() else path/f'{i}.ref'
def capture(obj,xyzs,cache):
    table=None
    if cache.is_file():
        import hashlib
        with np.load(cache,allow_pickle=False) as vals:
            if cache.with_suffix('.xyz').exists():assert hashlib.sha256(xyzs).hexdigest()==str(vals['sha'])
            else:
                record=json.loads((cache.parent/'comparison.json').read_text())['checks'][int(cache.stem)]
                assert record['sha']==str(vals['sha']) and hashlib.sha256(xyzs).hexdigest()==record['ref']
            shapes,weights,err=vals['shapes'],vals['weights'],float(vals['err'])
            if 'table' in vals:
                table,step=vals['table'],float(vals['step'])
    else:shapes,weights,err=reduce_shapes(xyzs,limit_of(obj.name[7:]))
    assert err<limit_of(obj.name[7:])+1e-6,(obj.name,err)
    if len(shapes):
        obj.shape_key_add(name='Basis',from_mix=False)
        keys=obj.data.shape_keys;keys.name='窗边 · '+obj.name[7:]
        for i,f in enumerate(shapes):
            k=obj.shape_key_add(name='动态 %03d'%(i+1),from_mix=False)
            k.slider_min=-1
            k.data.foreach_set('co',f)
            curve(keys,k.path_from_id('value'),weights[:,i])
    if table is not None:
        offsets.install(obj,table,step,cache.with_suffix('.table.png'))
    return dict(shapes=len(shapes),errorMM=err*1000,stepMM=step*1000 if table is not None else 0.)
def paper(obj,material):
    # 互动页用正面剔除。离线保留两张不透明印刷面，厚度顺随翻页法线。
    # 先去除原纸在书脊竖轴上的半厚，再沿各自向外的法线还原。只影响 03 两页。
    if material.name not in ('bay_Print2','bay_Print3'):return material
    side=1 if material.name=='bay_Print2' else -1
    ng=bpy.data.node_groups.new('纸厚 · '+obj.name,'GeometryNodeTree')
    for io in ('INPUT','OUTPUT'):ng.interface.new_socket(name='Geometry',in_out=io,socket_type='NodeSocketGeometry')
    def node(kind,x,y):
        item=ng.nodes.new(kind);item.location=(x,y);return item
    start=node('NodeGroupInput',-716,244);end=node('NodeGroupOutput',565,244)
    pos=node('GeometryNodeInputPosition',-730,0)
    store=node('GeometryNodeStoreNamedAttribute',-486,244)
    store.domain='POINT';store.data_type='FLOAT_VECTOR';store.inputs['Name'].default_value='纸面 · 原采样'
    normal=node('GeometryNodeInputNormal',-472,-157)
    rotate=node('ShaderNodeVectorMath',-227,-55);rotate.operation='MULTIPLY_ADD'
    rotate.inputs[1].default_value=(.00018,)*3
    rotate.inputs[2].default_value=(0,0,-side*.00018)
    move=node('GeometryNodeSetPosition',251,244)
    link=ng.links.new
    link(start.outputs[0],store.inputs['Geometry']);link(pos.outputs[0],store.inputs['Value'])
    link(normal.outputs['Normal'],rotate.inputs[0]);link(rotate.outputs[0],move.inputs['Offset'])
    link(store.outputs['Geometry'],move.inputs['Geometry']);link(move.outputs[0],end.inputs[0])
    obj.modifiers.new('纸厚 · 沿曲面还原','NODES').node_group=ng
    assert material.node_tree.nodes.active.type=='TEX_IMAGE'
    return material
def original(sc):
    book=sc.objects.get('bay_Book')
    assert book
    exclude={book,*book.children_recursive}
    return {o for o in sc.objects if o.name.startswith('actor_')}|exclude
def reflected_light(room,scene):
    # 暖色补光只照亮 03 窗边。材质、窗外夕阳和迎客镜头沿用同一份房间。
    data=bpy.data.lights.new('纸窗回光','AREA')
    data.energy=8
    data.size=.885;data.shape='DISK';data.color=(1,.775,.638)
    obj=bpy.data.objects.new('03 · 纸窗回光',data)
    scene.collection.objects.link(obj)
    obj.location=(.195,1.42,1.46)
    obj.rotation_euler=(Vector((-.475,1.94,.87))-obj.location).to_track_quat('-Z','Y').to_euler()
    assert [s.name for s in bpy.data.scenes if obj.name in s.objects]==[scene.name]
    # 让蓝顶光越过额发，保留原来的天花板冷光。灯集合只替换 03 这边。
    shared=bpy.data.collections.get('Studio_Camera_And_Lights')
    if shared is None or shared.name not in scene.collection.children:return
    index=bpy.data.collections.new('03 · 舱灯')
    scene.collection.children.unlink(shared)
    scene.collection.children.link(index)
    for item in shared.objects:
        duplicate=item
        if item.name=='Studio_Clerestory':
            duplicate=item.copy();duplicate.name='03 · 蓝顶光';duplicate.location.z=1.53
        index.objects.link(duplicate)
    assert 'Studio_Clerestory' not in scene.objects
    assert 'Studio_Clerestory' in room.objects

def build(room,path):
    start=time.monotonic()
    scene=bpy.data.scenes.new(READ)
    scene.world=room.world
    # 房间复用原件。只剔除迎客角色与原绘本，含外壳的版本沿用 01 的排除。
    for c in room.collection.children:
        if c.name.startswith('actor_Studio'):continue
        if not c.name.startswith('bay_Studio'):
            scene.collection.children.link(c)
        else:
            fixed=bpy.data.collections.new('03 · 海湾静物')
            scene.collection.children.link(fixed)
            book=room.objects['bay_Book'];skip={book,*book.children_recursive}
            linen=[]
            for o in c.all_objects:
                if o in skip:continue
                if softseat.kind(o):linen.append(o)
                else:fixed.objects.link(o)
    reflected_light(room,scene)
    if bpy.data.scenes.get(scenes.OUTSIDE):scenes.shell(scene).exclude=True
    def group(label):
        c=bpy.data.collections.new('03 · '+label)
        scene.collection.children.link(c)
        return c
    face=group('额发和眉眼');body=group('啾啾 · 接触动作');pages=group('翻页绘本');cams=group('取还书相机')
    data=json.loads((path/'take.json').read_text())
    seq=data['track']
    info=dict(first=seq[0]['time'],last=seq[-1]['time'],n=len(seq),rate=data['fps'],mode=data['mode'],parts=[])
    scene.frame_start=1;scene.frame_end=len(seq);scene.render.fps=data['fps']
    scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.use_denoising=True
    scene.cycles.samples=room.cycles.samples
    scene.view_settings.view_transform=room.view_settings.view_transform
    scene.view_settings.look=room.view_settings.look;scene.view_settings.exposure=room.view_settings.exposure
    scene.render.resolution_x=room.render.resolution_x;scene.render.resolution_y=room.render.resolution_y
    scene.render.resolution_percentage=100;scene.render.filepath='//读书/窗边_'
    scene.sync_mode='NONE'
    info['support']=softseat.build(group('座垫与靠枕'),linen,seq,reduce_shapes,curve)
    info['head']=replay_face(room,face,seq)
    if (path/'fringe.json').is_file():
        import importlib.util
        modpath=Path(__file__).resolve().parents[1]/'portrait/fringe/inertia/animate.py'
        spec=importlib.util.spec_from_file_location('studio_breeze',modpath)
        breeze=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(breeze)
        info['inertia']=breeze.animate(path,{o.name:o for o in face.objects if o.name.startswith('reader_Fringe_')},curve)
    hinge=node(pages,'reader_Book');moves(hinge,seq,'book')
    mat=opaque()
    for ob in data['objects']:
        i=ob['i'];reading=ob['part']=='book';n=ob['n']
        label='reader_'+ob['name']
        geo=bpy.data.meshes.new(label)
        v=np.fromfile(raw_file(path,i),'f').reshape(-1,3*n)
        ids=np.fromfile(path/f'{i}.tri','i')
        geo.from_pydata(v[0].reshape(-1,3).tolist(),[],ids.reshape(-1,3).tolist())
        geo.update()
        assert len(v) in (1,len(seq)) or raw_file(path,i).suffix=='.ref'
        geo.polygons.foreach_set('use_smooth',np.ones(len(geo.polygons),dtype=bool))
        obj=node(pages if reading else body,label,geo)
        if reading:
            obj.parent=hinge
            geo.materials.append(paper(obj,bpy.data.materials[ob['mat']]))
            tex=geo.uv_layers.new(name='图画')
            uv=np.fromfile(path/f'{i}.uv','f').reshape(n,2)
            tex.uv.foreach_set('vector',uv[ids].ravel())
        else:
            geo.materials.append(mat)
            color=geo.color_attributes.new('织色','FLOAT_COLOR','POINT')
            color.data.foreach_set('color',np.fromfile(path/f'{i}.rgba','f'))
        part=dict(i=i,name=obj.name,n=n,**capture(obj,v,path/f'{i}.npz'))
        info['parts'].append(part)
        print('关键帧',i,obj.name,n,part['shapes'],round(part['errorMM'],6),round(time.monotonic()-start,2),flush=True)
    viewport.display_color(scene,'reader_',mat)
    import importlib.util
    modpath=Path(__file__).resolve().parents[1]/'motion/studio/threads.py'
    spec=importlib.util.spec_from_file_location('studio_threads',modpath)
    threads=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(threads)
    threads.dress_reader(body)
    for name,pos,target,lens in [
        ('03 · 窗边全身',(1.03,1.075,.73),(-.451,.58,-1.41),22.5),
        ('03 · 读书与望雨',(.177,.786,-1.198),(-.524,.681,-1.986),46.04),
        ('03 · 手与绘本',(.323,1.303,-.955),(-.472,.662,-2.036),31),
        ('03 · 侧面指尖',(.491,1.134,-2.506),(-.463,.421,-2.08),39)]:
        camera=bpy.data.cameras.new(name)
        o=node(cams,name,camera)
        camera.sensor_fit='HORIZONTAL';camera.lens=lens;camera.clip_start=.009
        camera.passepartout_alpha=1
        o.location=xyz(pos);o.rotation_euler=(Vector(xyz(target))-o.location).to_track_quat('-Z','Y').to_euler()
        if name.endswith('全身'):scene.camera=o
    stage=None;marks=[]
    for k,f in enumerate(seq):
        if stage!=f.get('phase'):
            marks.append([k+1,f['time'],f.get('phase')]);stage=f.get('phase')
    info['marks']=marks
    zh={'approach':'靠近海窗','settle':'落座','lift':'托书','watch':'看海','page':'翻页','read':'阅读','return':'翻回与离席'}
    for j,t,name in marks:scene.timeline_markers.new(zh.get(name,'站定'),frame=j)
    if data['mode']=='full':
        for t,key in [(4.44,'抬膝'),(6.95,'托起书角'),(7.29,'重心落手'),(7.61,'双手接住'),(12.8,'窗外'),(16.06,'回眸'),(18.65,'翻过书脊'),(22.38,'还页'),(23.102,'收书'),(24.1,'送回左侧'),(25.35,'放下'),(26.14,'收手'),(28.14,'撑起')]:
            scene.timeline_markers.new(key,frame=int(round(t*scene.render.fps))+1)
    assert not original(room).intersection(set(scene.objects))
    info['duration']=time.monotonic()-start
    (path/'make.json').write_text(json.dumps(info,indent=2,ensure_ascii=False))
    scene.frame_set(1)
    print('时间轴完成',len(seq),info['duration'],flush=True)

def inspect(room,path,views=(),width=880,samples=8,output=None):
    # 保存后，另起进程，从 FCurve 求值后的三维世界点反核受控交互。
    window=bpy.context.window
    scene=bpy.data.scenes[READ]
    assert not set(room.objects).intersection(o for o in scene.objects if o.name.startswith('reader_'))
    assert not original(room).intersection(set(scene.objects))
    assert len([o for o in scene.objects if o.name.startswith('reader_Book')])==1
    assert len([o for o in scene.objects if o.name.startswith('reader_09')])==1
    assert not any(o.name.startswith('reader_') for o in room.objects)
    if 'Studio_Clerestory' in room.objects:
        assert 'Studio_Clerestory' not in scene.objects
        assert abs(scene.objects['03 · 蓝顶光'].location.z-1.53)<.00001
        assert scene.objects['03 · 纸窗回光'].data.energy==8
        assert all('03 · 纸窗回光' not in s.objects and '03 · 蓝顶光' not in s.objects for s in bpy.data.scenes if s!=scene)
    clock=time.monotonic()
    window.scene=scene
    bpy.context.view_layer.update()
    camera=scene.camera
    areas=[a.spaces.active for a in window.screen.areas if a.type=='VIEW_3D']
    if bpy.data.scenes.get(scenes.OUTSIDE):assert all(a.camera==camera and not a.use_local_camera for a in areas)
    log=dict(scene=scene.name,camera=camera.name,enterMs=1000*(time.monotonic()-clock),frames=scene.frame_end,tests=[],parts={})
    data=json.loads((path/'take.json').read_text())
    origin=json.loads((path/'make.json').read_text())
    seq=data['track'];assert len(seq)==scene.frame_end
    targets=[]
    checkfile=path/'comparison.json'
    picks=json.loads(checkfile.read_text())['picks'] if checkfile.is_file() else None
    for part in origin['parts']:
        name=part['name'];ob=scene.objects[name]
        v=np.memmap(raw_file(path,part['i']),dtype='f',mode='r').reshape(-1,part['n'],3)
        targets.append((part,ob,v))
    sampling=list(range(1,scene.frame_end+1)) if len(seq)<100 else sorted(set([1,scene.frame_end]+list(range(1,scene.frame_end,13))+[1+int(v) for v in views]))
    if picks is not None:sampling=[j+1 for j in picks]
    for frame in sampling:
        clock=time.monotonic()
        scene.frame_set(frame)
        graph=bpy.context.evaluated_depsgraph_get()
        elapsed=time.monotonic()-clock
        current=seq[frame-1]
        softErr,sink=softseat.check(scene,origin['support'],graph,current)
        log['supportErrorMM']=max(log.get('supportErrorMM',0.),softErr)
        log['deepestMM']=max(log.get('deepestMM',0.),sink)
        smile=scene.objects['reader_Smile'].data.shape_keys
        for label in ('Warmth','WhisperSmile','Focus'):
            delta=abs(smile.key_blocks[label].value-current['weights'][label])
            assert delta<1e-5,(label,frame,delta)
            log.setdefault('expressions',{})[label]=max(log.get('expressions',{}).get(label,0.),delta)
        if frame in (1,len(seq)):assert sink<.01,(frame,sink)

        bm=np.array(current['book']).reshape(4,4)
        worst=0
        for part,o,x in targets:
            q=o.evaluated_get(graph)
            geo=q.data
            assert len(geo.vertices)==part['n']
            if part.get('stepMM') and frame in [1,len(seq)]:
                normals=np.empty((len(geo.vertices),3),'f')
                geo.vertices.foreach_get('normal',normals.ravel())
                assert np.isfinite(normals).all() and np.median(np.linalg.norm(normals,axis=1))>.99
                assert len(geo.materials)>0
            xyz=np.empty((len(geo.vertices),3),'f')
            geo.vertices.foreach_get('co',xyz.ravel())
            base=x[0 if len(x)==1 else frame-1 if len(x)==len(seq) else picks.index(frame-1)]
            # 原样本与最终印刷面分列检验。前者沿用原压缩误差门限，后者还须包含定向半纸厚。
            if o.name in ('reader_bay_Recto','reader_bay_Verso'):
                original_xyz=np.empty_like(xyz)
                geo.attributes['纸面 · 原采样'].data.foreach_get('vector',original_xyz.ravel())
                error=float(np.max(np.linalg.norm(xyz-base,axis=1))*1000)
                out=log.setdefault('printedSurfaceMM',{})
                out[o.name]=max(out.get(o.name,0.),error)
                assert error<.370,(frame,o.name,error)
                xyz=original_xyz
            if o.parent:
                mat=np.array(q.matrix_world)
                xyz=xyz@mat[:3,:3].T+mat[:3,3]
                base=base@bm[:3,:3].T+bm[:3,3]
            err=float(np.max(np.linalg.norm(xyz-base,axis=1))*1000)
            log['parts'][o.name]=max(err,log['parts'].get(o.name,0))
            worst=max(worst,err)
        log['tests'].append(dict(frame=frame,t=current['time'],phase=current.get('phase'),ms=elapsed*1000,mm=worst))
    dest=output or path
    dest.mkdir(parents=True,exist_ok=True)
    log['seekMedianMs']=float(np.median([k['ms'] for k in log['tests']]))
    log['seekMaxMs']=max(k['ms'] for k in log['tests'])
    log['worstMM']=max(log['parts'].values())
    (dest/'reopen.json').write_text(json.dumps(log,indent=2,ensure_ascii=False))
    print('读回',log['frames'],len(sampling),'中位毫秒',log['seekMedianMs'],'最大',log['seekMaxMs'],'误差',log['worstMM'],flush=True)
    assert all(v<1000*limit_of(k[7:])+.005 for k,v in log['parts'].items())
    import iris,crease
    # 包含 01、02 的视线要保持不动。03 仅跟自己 949 帧的局部 UV 和闭合相关。
    checks=[]
    for k in [0,218,281,384,482,539,560,655,721,811,948] if len(seq)>120 else [0,len(seq)-1]:
        scene.frame_set(k+1)
        graph=bpy.context.evaluated_depsgraph_get()
        track=seq[k]
        eyelids=next(o for o in scene.objects if o.name.startswith('reader_09'))
        q=eyelids.evaluated_get(graph)
        creaseErr=crease.verify(eyelids,q,1.-track['soft'])
        errors={}
        for name,sign in [('reader_Left',1),('reader_Right',-1)]:
            ob=scene.objects[name]
            uvLimits=iris.inspect(ob)
            g=ob.evaluated_get(graph).data
            pos=np.empty((len(g.vertices),3),'f');g.vertices.foreach_get('co',pos.ravel())
            ids=np.empty(len(g.loops),'i');g.loops.foreach_get('vertex_index',ids)
            tex=np.empty((len(ids),2),'f')
            g.uv_layers[iris.UV].uv.foreach_get('vector',tex.ravel())
            x,gaze,y=track['paint'];uv=iris.coords(sign*x+gaze,y)
            error=float(np.max(abs(tex-(pos[ids][:,[0,2]]*200/iris.SPAN+uv[:2]))))
            assert error<1e-6,(k,name,error)
            errors[name]=dict(uv=uvLimits,maxError=error)
        checks.append(dict(frame=k+1,soft=track['soft'],creaseError=creaseErr,eyes=errors))
    (dest/'眼神回读.json').write_text(json.dumps(checks,indent=2,ensure_ascii=False))
    if (path/'fringe.json').exists():
        import importlib.util
        script=Path(__file__).resolve().parents[1]/'portrait/fringe/inertia/readback.py'
        spec=importlib.util.spec_from_file_location('studio_readback',script)
        branch=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(branch)
        branch.inspect(path,scene,dest/'发梢回读.json')
    for i,key in enumerate(views):
        frame=abs(int(key))+1
        scene.frame_set(frame)
        scene.camera=scene.objects['03 · 读书与望雨'] if key<0 else scene.objects['03 · 手与绘本'] if i%3==1 else camera if i%3==0 else scene.objects['03 · 侧面指尖']
        scene.render.resolution_x=width;scene.render.resolution_y=round(width*9/16)
        scene.cycles.samples=samples
        scene.render.filepath=str((dest/f'{frame:04d}-{i}.png').resolve())
        bpy.ops.render.render(write_still=True,scene=scene.name)
    scene.frame_set(1)
    scene.camera=camera
    window.scene=room
    assert window.scene==room
