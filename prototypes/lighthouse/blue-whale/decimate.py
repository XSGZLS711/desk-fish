"""读取原件全部顶点和三角面，直接用 Blender 折叠简化，保留曲率与面序。"""
from pathlib import Path
import hashlib,struct,json
import bpy
import numpy as np
base=Path(__file__).resolve().parent
source=base/'original.glb'
with source.open('rb') as f:
    assert hashlib.file_digest(f,'sha256').hexdigest()=='8b64adbab302e5aa617d1be5d8587b34bdb900eaf8698e948bb67a7faf2a72dd'
    f.seek(0);magic,version,size,length,name=struct.unpack('<4sIII4s',f.read(20))
    d=json.loads(f.read(length));assert d['meshes'][0]['primitives'][0]['attributes']=={'POSITION':0,'NORMAL':1}
    assert f.read(8)[4:]==b'BIN\x00'
def view(k,dtype):
    return np.memmap(source,dtype=dtype,mode='r',offset=length+28+d['bufferViews'][k]['byteOffset'],shape=(d['accessors'][k]['count']//(3 if k==2 else 1),3))
p=view(0,'<f4');idx=view(2,'<u4')
q=p;f=idx.view("i")
bpy.ops.wm.read_factory_settings(use_empty=True)
mesh=bpy.data.meshes.new('三角网格原件')
mesh.vertices.add(len(q));mesh.vertices.foreach_set("co",q.ravel())
mesh.loops.add(f.size);mesh.loops.foreach_set('vertex_index',f.ravel())
mesh.polygons.add(len(f));mesh.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype='i'))
mesh.update(calc_edges=True)
o=bpy.data.objects.new('原件对照',mesh);bpy.context.scene.collection.objects.link(o)
bpy.context.view_layer.objects.active=o;o.select_set(True)
print('原件',p.shape,idx.shape,'导入 Blender',len(q),len(f),flush=True)
mod=o.modifiers.new('轻量保型','DECIMATE')
mod.ratio=57200/len(f);mod.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier=mod.name)
m=o.data
points=np.empty((len(m.vertices),3),'f');m.vertices.foreach_get('co',points.ravel())
tri=np.empty((len(m.loop_triangles),3),'i');m.loop_triangles.foreach_get('vertices',tri.ravel())
print('Blender 折叠后',points.shape,tri.shape,flush=True)
assert 23000<len(points)<39000 and 49000<len(tri)<65000
np.savez_compressed(base/'knit-source.npz',positions=points,indices=tri)
