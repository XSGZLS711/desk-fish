"""仅在 03 的独立 reader_Fringe_ 副本上建立形态键，保持网格、材质、其余场景不动。"""
import json
import struct
import math
from array import array


def tracks(path):
    data=json.loads((path/'fringe.json').read_text())
    if (data['version'],data['fps'],data['cut'],len(data['frames']),len(data['keys']),len(data['shapes']))!=(1,30,21.4,949,4,16):
        raise ValueError('额发与 03 时间轴不一致')
    if (path/'take.json').exists():
        take=json.loads((path/'take.json').read_text())
        if take['fps']!=data['fps'] or take['cut']!=data['cut'] or len(take['track'])!=len(data['frames']):
            raise ValueError('03 与额发的帧数或离席时刻不符')
        if any(abs(i/30-rec['time'])>1e-7 for i,rec in enumerate(take['track'])):
            raise ValueError('03 与额发时间戳错位')
    if any(len(f)!=4 or any(not math.isfinite(v) or abs(v)>1 for v in f) for f in data['frames']):
        raise ValueError('额发权重无效')
    return data


def mapped(path,data,local):
    """GLB 可在导出时重新排序。按每一束的原始 float32 局部位置精确对齐。"""
    stream=(path/'fringe.bin').read_bytes()
    pos=0
    items={}
    for item in data['shapes']:
        name='reader_Fringe_'+item['name']
        n,j=item['count'],item['j']
        src=local[name]
        if len(src)!=3*n or j not in (0,2) or name in items:
            raise ValueError('额发原始拓扑有变 '+name)
        table={}
        for _ in range(n):
            row=struct.unpack_from('<9f',stream,pos)
            pos+=36
            p=row[:3]
            if p in table and table[p]!=row[3:]:
                raise ValueError('同一点对应两套位移 '+name)
            table[p]=row[3:]
        a,b=array('f'),array('f')
        seen=set()
        for i in range(0,3*n,3):
            p=tuple(src[i:i+3])
            d=table[p]
            a.extend(p[k]+d[k] for k in range(3))
            b.extend(p[k]+d[k+3] for k in range(3))
            seen.add(p)
        if len(seen)!=len(table):
            raise ValueError('额发存在未对齐的原点 '+name)
        items[name]=[(j,a),(j+1,b)]
    if pos!=len(stream):
        raise ValueError('额发数据长度不符')
    return items


def animate(path,objects,curve):
    data=tracks(path)
    local={}
    for name,o in objects.items():
        if not name.startswith('reader_Fringe_') or o.data.users!=1 or o.data.shape_keys:
            raise ValueError('03 必须使用独立且未变形的额发副本 '+name)
        src=array('f',[0.]*(3*len(o.data.vertices)))
        o.data.vertices.foreach_get('co',src)
        local[name]=src
    items=mapped(path,data,local)
    for name,channels in items.items():
        obj=objects[name]
        obj.shape_key_add(name='Basis',from_mix=False)
        keys=obj.data.shape_keys
        for j,points in channels:
            key=obj.shape_key_add(name=data['keys'][j],from_mix=False)
            key.slider_min=-1
            key.slider_max=1
            key.data.foreach_set('co',points)
            curve(keys,key.path_from_id('value'),[w[j] for w in data['frames']])
    return dict(objects=len(items),shapes=2*len(items),frames=len(data['frames']))
