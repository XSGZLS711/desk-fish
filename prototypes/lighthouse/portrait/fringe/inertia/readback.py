"""仅供总装在重开母工程并激活 03 后执行。读取曲线和最终世界顶点，不修改几何或保存工程。"""
import json
from pathlib import Path
from importlib.util import module_from_spec,spec_from_file_location
import numpy as np
import bpy


def helper(filename):
    p=Path(__file__).resolve().parent/filename
    spec=spec_from_file_location('fringe_verify_'+p.stem,p)
    module=module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def inspect(path,scene,output):
    path=Path(path)
    animation=helper('animate.py')
    loom=helper('../loom.py')
    data=animation.tracks(path)
    seq=json.loads((path/'take.json').read_text())['track']
    assert scene==bpy.context.window.scene and scene.frame_end==len(seq)==949
    assert scene.frame_start==1 and scene.render.fps==30
    meshes={o.name:o for o in scene.objects if o.type=='MESH' and o.name.startswith('reader_Fringe_')}
    base={'reader_Fringe_'+name:np.asarray([(x,-z,y) for x,y,z in item.v],'f').ravel() for name,item in loom.pieces()}
    assert set(meshes)==set(base) and len(base)==25
    # 映射按源件原点。检查保留的九件以及每条有正、负幅度的曲线。
    shapes=animation.mapped(path,data,base)
    resolved={}
    max_weight=0.
    evaluated=0
    for name,obj in meshes.items():
        assert obj.parent.name=='reader_头骨'
        keys=obj.data.shape_keys
        if name not in shapes:
            assert not keys,name
            continue
        assert len(keys.key_blocks)==3 and keys.use_relative,name
        ad=keys.animation_data
        bag=ad.action.layers[0].strips[0].channelbag(ad.action_slot)
        assert len(bag.fcurves)==2
        resolved[name]=[]
        for j,points in shapes[name]:
            k=keys.key_blocks[data['keys'][j]]
            assert k.slider_min<=-1 and k.slider_max>=1 and not k.mute
            fc,=[f for f in bag.fcurves if f.data_path==k.path_from_id('value')]
            max_weight=max(max_weight,max(abs(fc.evaluate(i+1)-row[j]) for i,row in enumerate(data['frames'])))
            evaluated+=len(data['frames'])
            resolved[name].append((j,np.asarray(points,'d')-base[name]))
    assert max_weight<1.e-5,max_weight
    probes=sorted(set([0,7,15,16,90,138,216,273,317,318,384,503,558,576,642,735,780,857,914,926,927,928,929,933,934,935,943,948]))
    report=dict(scene=scene.name,frames=len(seq),meshes=len(meshes),shapes=2*len(shapes),weightsChecked=evaluated,
                maxWeightError=max_weight,vertices=sum(len(v)//3 for v in base.values()),tests=[])
    first=scene.frame_current
    try:
        for i in probes:
            scene.frame_set(i+1)
            dg=bpy.context.evaluated_depsgraph_get()
            head=np.asarray(seq[i]['head'],'d').reshape(4,4)
            worst=0.
            for name,obj in meshes.items():
                wanted=base[name].astype('d')
                for j,delta in resolved.get(name,[]):wanted+=data['frames'][i][j]*delta
                expected=wanted.reshape(-1,3)@head[:3,:3].T+head[:3,3]
                active=obj.evaluated_get(dg)
                actual=np.empty((len(active.data.vertices),3),'f')
                active.data.vertices.foreach_get('co',actual.ravel())
                m=np.array(active.matrix_world)
                world=actual@m[:3,:3].T+m[:3,3]
                err=float(np.max(np.linalg.norm(world-expected,axis=1))*1000)
                worst=max(worst,err)
            report['tests'].append(dict(frame=i+1,time=i/30,phase=seq[i].get('phase'),maxWorldMM=worst))
    finally:
        scene.frame_set(first)
    report['worstMM']=max(t['maxWorldMM'] for t in report['tests'])
    output=Path(output)
    if output.suffix.lower()!=".json":output=output/"fringe-reopen.json"
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2,ensure_ascii=False))
    print('03 额发回读',report['weightsChecked'],'权重',len(probes),'帧',report['vertices'],'顶点',report['worstMM'],'mm',flush=True)
    assert report['worstMM']<.01,report['worstMM']
    return report
