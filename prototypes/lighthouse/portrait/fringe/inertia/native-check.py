"""验证 Blender 网格控制点顺序与 Three.js 相对形态对应，独立检查不调 Blender。"""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
from array import array
import json
import struct
import math
from animate import tracks,mapped
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
import loom

path=Path(sys.argv[1])
data=tracks(path)
src={'reader_Fringe_'+name:array('f',(a for x,y,z in mesh.v for a in (x,-z,y))) for name,mesh in loom.pieces()}
items=mapped(path,data,src)
assert len(items)==16 and len(src)==25
offset=0
buf=(path/'fringe.bin').read_bytes()
vertices=0
peak=0
for entry in data['shapes']:
    n=entry['count']
    name='reader_Fringe_'+entry['name']
    vertices+=n
    table={}
    for i in range(n):
        b=struct.unpack_from('<9f',buf,offset)
        offset+=36
        table[b[:3]]=b[3:]
    for channel,(k,arr) in enumerate(items[name]):
        assert k==entry['j']+channel
        for i in range(0,3*n,3):
            p=tuple(src[name][i:i+3])
            delta=table[p][channel*3:channel*3+3]
            peak=max(peak,math.sqrt(sum((arr[i+j]-p[j]-delta[j])**2 for j in range(3))))
assert peak*400<.0001
print(json.dumps(dict(vertices=vertices,meshes=len(items),shapes=2*len(items),frames=len(data['frames']),maxErrorBoundMM=peak*400)))
