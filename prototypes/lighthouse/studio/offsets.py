"""原生形态键保留主体姿态。偏差按第几帧、第几个点保存为三轴整数表，几何节点负责按时钟线性插值。"""
import bpy, numpy as np
import struct, zlib, time, hashlib
from pathlib import Path

def codebook(data,tolerance):
    # 权重必须给 Blender 的单精度、子帧线性插值与节点坐标采样留出余量。
    base=data[0];A=data.astype('d')-base
    val,Q=np.linalg.eigh(A@A.T)
    Q=Q[:,::-1]
    step=.77*tolerance
    rank=20
    while True:
        u=Q[:,:rank];scale=np.max(np.abs(u),axis=0)
        weights=(u/scale).astype('f')
        shapes=((u*scale).T@A+base).astype('f')
        raw=data-(base+weights@(shapes-base))
        if np.max(np.abs(raw))<125*step or rank>=len(data):break
        rank=min(len(data),int(1.4*rank)+3)
    codes=np.rint(raw/step)
    assert np.max(np.abs(codes))<=127
    err=np.max(np.linalg.norm((raw-codes*step).reshape(-1,3),axis=1))
    assert err<tolerance*.74
    table=(codes+128).astype('u1').reshape(len(data),-1,3)
    return shapes,weights,float(err),table,step

def encode(table,path):
    # 离线单文件的一种无损数据容器。RGB 各存一项顶点位移，绝不连到表面材质。
    rows,cols,dim=table.shape;assert dim==3 and cols<16384
    def chunk(t,buf):
        return struct.pack('>I',len(buf))+t+buf+struct.pack('>I',zlib.crc32(t+buf))
    header=struct.pack('>IIBBBBB',cols,rows,8,2,0,0,0)
    stream=b''.join(b'\0'+row.tobytes() for row in table[::-1])
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(stream,2))+chunk(b'IEND',b''))

def install(obj,table,step,path):
    encode(table,path)
    img=bpy.data.images.load(str(path),check_existing=False)
    img.colorspace_settings.name='Non-Color'
    img.name='三轴精修 · '+obj.name
    img.pack()
    path.unlink()
    F,N,_=table.shape
    assert N==len(obj.data.vertices) and list(img.size)==[N,F]
    tree=bpy.data.node_groups.new('压褶与发束 · '+obj.name,'GeometryNodeTree')
    for side in ('INPUT','OUTPUT'):tree.interface.new_socket(name='Geometry',in_out=side,socket_type='NodeSocketGeometry')
    def node(kind,x,y):
        m=tree.nodes.new(kind);m.location=(x,y)
        return m
    def scale(src,idx,count,offset,x,y):
        m=node('ShaderNodeMath',x,y);m.operation='MULTIPLY_ADD'
        tree.links.new(src.outputs[idx],m.inputs[0])
        m.inputs[1].default_value=1/count;m.inputs[2].default_value=offset/count
        return m
    connect=tree.links.new
    start=node('NodeGroupInput',-320,480)
    end=node('NodeGroupOutput',610,455)
    push=node('GeometryNodeSetPosition',385,423)
    co=node('ShaderNodeCombineXYZ',-397,103)
    clock=node('GeometryNodeInputSceneTime',-868,-84)
    index=node('GeometryNodeInputIndex',-862,154)
    connect(scale(index,0,N,.5,-665,200).outputs[0],co.inputs[0])
    connect(scale(clock,'Frame',F,-.5,-665,-54).outputs[0],co.inputs[1])
    field=node('GeometryNodeImageTexture',-165,158)
    field.interpolation='Linear';field.extension='EXTEND'
    field.inputs['Image'].default_value=img
    connect(co.outputs[0],field.inputs['Vector'])
    delta=node('ShaderNodeVectorMath',82,205);delta.operation='MULTIPLY_ADD'
    delta.inputs[1].default_value=(255*step,)*3;delta.inputs[2].default_value=(-128*step,)*3
    connect(field.outputs['Color'],delta.inputs[0])
    connect(start.outputs[0],push.inputs['Geometry'])
    connect(delta.outputs[0],push.inputs['Offset'])
    connect(push.outputs[0],end.inputs[0])
    m=obj.modifiers.new('纤维微调 · 依原顶点顺序','NODES');m.node_group=tree
    obj['三轴步距毫米']=step*1000
    obj['采样顶点数']=N

def rehearse(path):
    import reading,json
    base=np.memmap(path/'0.ref','f',mode='r').reshape(107,-1)[0]
    with np.load(path/'0.npz',allow_pickle=False) as d:
        V=base+d['weights']@(d['shapes']-base)
    # 本轮先核最高复杂度的 13332 点旧样。定版按最终时间线对照原始坐标，不使用试样。
    mesh=bpy.data.meshes.new('试演');obj=bpy.data.objects.new('试演',mesh)
    bpy.context.scene.collection.objects.link(obj)
    faces=np.fromfile(path/'0.tri','i').reshape(-1,3)
    mesh.from_pydata(base.reshape(-1,3).tolist(),[],faces.tolist())
    mesh.update()
    shapes,w,err,t,step=codebook(V,.00012)
    print('试压键数',len(shapes),'量化误差毫米',err*1000,flush=True)
    obj.shape_key_add(name='Basis',from_mix=False)
    for i,shape in enumerate(shapes):
        k=obj.shape_key_add(name='形态',from_mix=False);k.slider_min=-1
        k.data.foreach_set('co',shape)
        reading.curve(mesh.shape_keys,k.path_from_id('value'),w[:,i])
    install(obj,t,step,path/'test.png')
    scene=bpy.context.scene;scene.frame_end=949
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(path/'test.blend'),compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(path/'test.blend'),use_scripts=False)
    scene=bpy.context.scene;obj=scene.objects['试演']
    rates=[];peak=0.;minimum=1
    for scale in (1.,1.16):
        obj.scale=(scale,)*3
        for i in [0,2,114,123,408,492,515,623,748,789,801,835,904,947,948]:
            for sub in ([0,.333,.85] if i<948 else [0]):
                start=time.monotonic()
                scene.frame_set(i+1,subframe=sub)
                ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
                rates.append(1000*(time.monotonic()-start))
                points=np.empty_like(base);norm=np.empty_like(base)
                ev.data.vertices.foreach_get('co',points)
                ev.data.vertices.foreach_get('normal',norm)
                minimum=min(minimum,float(np.min(np.linalg.norm(norm.reshape(-1,3),axis=1))))
                wanted=V[i]*(1-sub)+V[min(i+1,948)]*sub
                peak=max(peak,float(np.max(np.linalg.norm((points-wanted).reshape(-1,3),axis=1))*scale*1000))
    report=dict(count=len(rates),peakMM=peak,normalMin=minimum,midMs=float(np.median(rates)),maxMs=max(rates),size=(path/'test.blend').stat().st_size)
    print(report,flush=True)
    assert peak<.12 and np.all(np.isfinite(norm))
    (path/'pilot.json').write_text(json.dumps(report))
