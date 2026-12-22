"""把同一组骨盆承重轨迹烘焙到 03 场景的原装坐垫与靠枕。仅拷贝受力裁片，01 和 02 保持未坐状态。"""
from mathutils import Matrix
import bpy
import numpy as np

def kind(o):
    if o.type!='MESH' or not o.parent:return
    if o.parent.name=='bay_StripedThrow':
        # 流苏垂在座垫下方，避免把静止的绳结复制到表演场景。
        return None if o.name.startswith('bay_Fringe') else 'window'
    return {'bay_IndigoRest':'indigo','bay_SailorRest':'sailor','bay_Pad04':'window',
            'bay_Pad05':'window','bay_Pad06':'window','bay_Pad07':'window'}.get(o.parent.name)

def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3-2*t)

def bell(x,r):
    return np.exp(-(x/r)**2)

def movement(points,key,s):
    # 本地坐标映射与 motion/support.mjs 的几何一致。形态键保存世界坐标，读取不依赖脚本。
    x,zneg,y=points.T
    z=-zneg
    delta=np.zeros_like(points)
    if not s or not s['load']:return delta
    if key=='window':
        dx=x-s['x'];dz=z-s['z']
        d=np.hypot(dx,dz);press=1-smooth(d,.09,.242)
        rim=bell(d-.214,.043)
        fold=np.sin(69*dx+19*dz)*np.sin(38*dz-12*dx)
        delta[:,2]=smooth(y,.133,.191)*s['sink']*(-press+(.202+.081*fold)*rim)*(d<=.34)
    else:
        main=key=='indigo';yaw=.947 if main else 1.162
        dx=x+(1.068 if main else 1.014);dz=z+(2.061 if main else 1.711)
        a=dx*np.cos(yaw)-dz*np.sin(yaw);b=dx*np.sin(yaw)+dz*np.cos(yaw)
        reach=bell(s['x']+.65,.237)*bell(s['z']+(2.057 if main else 1.71),.256 if main else .211)
        pressure=s['load']*reach*smooth(b,-.079,.093)
        d=bell(a-.08,.168)*bell(y-.43,.203)
        shift=pressure*(-.034*d+.004*bell(d-.22,.137))
        delta[:,0]=np.sin(yaw)*shift;delta[:,1]=-np.cos(yaw)*shift;delta[:,2]=-.008*pressure*d
    return delta

def build(group,items,seq,reduce,curve):
    states=[];indices=[];seen={}
    for row in seq:
        s=row.get('support')
        v=(s['x'],s['z'],s['sink']) if s and s['load'] else None
        if v not in seen:
            seen[v]=len(states);states.append(s)
        indices.append(seen[v])
    assert states and not (states[0] and states[0]["load"])
    result={'samples':len(states),'frames':len(seq),'pieces':[]}
    graph=bpy.context.evaluated_depsgraph_get()
    for o in items:
        tag=kind(o)
        new=o.copy();new.name='03 · '+o.name
        # 搭毯的织物厚度按与 GLB 相同的修改器求值，避免只录制外层、漏掉内衬。
        if o.modifiers:
            new.data=bpy.data.meshes.new_from_object(o.evaluated_get(graph))
            new.modifiers.clear()
        else:new.data=o.data.copy()
        new.parent=None
        new.matrix_world=Matrix.Identity(4)
        new.data.transform(o.matrix_world)
        group.objects.link(new)
        mesh=new.data
        co=np.empty(len(mesh.vertices)*3,'f')
        mesh.vertices.foreach_get('co',co)
        points=co.reshape(-1,3)
        track=np.stack([(points+movement(points,tag,s)).ravel() for s in states])
        shapes,weights,err=reduce(track,.000070)
        if len(shapes):
            new.shape_key_add(name='Basis',from_mix=False)
            for j,shape in enumerate(shapes):
                k=new.shape_key_add(name='压褶 %02d'%(j+1),from_mix=False)
                k.slider_min=-1
                k.data.foreach_set('co',shape)
                curve(mesh.shape_keys,k.path_from_id('value'),weights[indices,j])
        result['pieces'].append(dict(name=new.name,kind=tag,shapes=len(shapes),errorMM=err*1000))
    assert any(r['shapes'] for r in result['pieces']) and all(r['errorMM']<.071 for r in result['pieces'])
    print('承重轨道',len(items),'件',len(states),'种载荷',max(r['errorMM'] for r in result['pieces']),'毫米',flush=True)
    return result

def check(scene,info,graph,row):
    worst=0.;sink=0.
    for rec in info['pieces']:
        o=scene.objects[rec['name']];v=o.data.vertices
        assert o.parent is None and o.matrix_world==Matrix.Identity(4)
        initial=np.empty((len(v),3),'f')
        if o.data.shape_keys:o.data.shape_keys.key_blocks[0].data.foreach_get('co',initial.ravel())
        else:v.foreach_get('co',initial.ravel())
        values=np.empty_like(initial)
        o.evaluated_get(graph).data.vertices.foreach_get('co',values.ravel())
        off=movement(initial,rec['kind'],row.get('support'))
        worst=max(worst,float(np.max(np.linalg.norm(values-initial-off,axis=1)))*1000)
        if rec['kind']=='window':sink=max(sink,float(np.max(initial[:,2]-values[:,2]))*1000)
    assert worst<.073,worst
    return worst,sink
