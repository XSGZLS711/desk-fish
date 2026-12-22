"""核对导出 GLB 实际顶点与原生建模控制笼。仅用标准库，不需要启动 Blender。"""
from pathlib import Path
from collections import Counter
from struct import unpack_from,pack
from hashlib import sha256
import json,sys
sys.dont_write_bytecode=True
import loom,whispers

def check():
    file=Path(__file__).resolve().parents[2]/'studio/models/fringe.glb'
    buf=file.read_bytes()
    assert buf[:4]==b'glTF' and unpack_from('<I',buf,8)[0]==len(buf)
    size=unpack_from('<I',buf,12)[0]
    doc=json.loads(buf[20:20+size])
    table={n['name']:doc['meshes'][n['mesh']] for n in doc['nodes'] if 'mesh' in n}
    vertices=triangles=0
    for key,loomed in [*loom.pieces(),('Whispers',whispers.weave(loom))]:
        mesh=table.pop('fringe_'+key)
        primitive,=mesh['primitives']
        attr=primitive['attributes']
        assert {'POSITION','NORMAL','COLOR_0','TEXCOORD_0'}<=set(attr)
        data=doc['accessors'][attr['POSITION']]
        indices=doc['accessors'][primitive['indices']]
        assert data['count']==len(loomed.v) and data['componentType']==5126 and data['type']=='VEC3',key
        tri=sum(len(face)-2 for face in loomed.f)
        assert indices['count']==3*tri,key
        # Blender 可在 glTF 顶点缓存优化时重排顶点。本分件没有 UV 接缝，用 float32 位置多重集合核对。
        floats=lambda p:pack('<fff',*p)
        raw=doc['bufferViews'][data['bufferView']]
        offset=28+size+raw.get('byteOffset',0)+data.get('byteOffset',0)
        stride=raw.get('byteStride',12)
        saved=Counter(buf[offset+i*stride:offset+i*stride+12] for i in range(data['count']))
        expected=Counter(floats(p) for p in loomed.v)
        assert expected==saved,(key,len(expected-saved))
        vertices+=data['count']
        triangles+=tri
    assert not table,table.keys()
    print(json.dumps(dict(sha256=sha256(buf).hexdigest(),meshes=len(doc['meshes']),
        vertices=vertices,triangles=triangles,colors=True,uv=True),ensure_ascii=False))
if __name__=='__main__':check()
