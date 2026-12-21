"""在 Blender 后台对 Tripo 小电脑原模减面、分色、统一尺寸，保留屏盖的转轴和键帽。"""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

source = Path(sys.argv[sys.argv.index("--") + 1])
target = Path(__file__).with_name("laptop.glb")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source), import_shading='NORMALS')
pieces = {int(o.name.removeprefix("tripo_part_")): o for o in bpy.context.scene.objects
          if o.type == 'MESH' and o.name.startswith("tripo_part_")}
if len(pieces) != 41:
    raise ValueError(f"需要原始 41 部件的小电脑，收到 {len(pieces)} 个部件")

colors = {}
def material(rgb):
    if rgb not in colors:
        m = bpy.data.materials.new('海盐_' + rgb)
        m.diffuse_color = [((int(rgb[k:k+2], 16) / 255 + .055) / 1.055) ** 2.4 for k in (0, 2, 4)] + [1]
        m.roughness = .72
        surface = m.node_tree.nodes.get('Principled BSDF')
        surface.inputs['Base Color'].default_value = m.diffuse_color
        surface.inputs['Roughness'].default_value = m.roughness
        colors[rgb] = m
    return colors[rgb]

# 原稿中 40 号只有四个点，位于底座内部。其余部件完全沿用下载的结构。
palette = {0:"739acb", 1:"52739e", 2:"a1cbe2", 3:"354875", 4:"82b5e6",
           5:"fcd28f", 6:"ffc581", 7:"fcd28f", 8:"d9eeff", 9:"ffbbae", 10:"ffe7ad", 28:"ffe7ad"}
pivot = Vector((0, .307, .086))
groups = {'Lid':[], 'Deck':[]}
bpy.ops.object.select_all(action='DESELECT')
for i, obj in sorted(pieces.items()):
    if i == 40:
        continue
    data = obj.data
    data.transform(obj.matrix_world)
    obj.parent = None
    obj.matrix_world.identity()
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("压缩桌边小模型", "DECIMATE")
    goal = [6600, 1900, 3300, 1400, 510, 580, 350, 580, 330][i] if i <= 8 else 192
    mod.ratio = min(1., goal / len(data.polygons))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    data = obj.data
    data.materials.clear()
    data.materials.append(material(palette.get(i, "fffbf1")))
    lid = i in (0, 3, 4, 6)
    for vertex in data.vertices:
        x,y,z = vertex.co - pivot
        # Blender 的负 Y 轴是导出坐标的正 Z 轴。键盘朝啾啾，屏盖背面向观众。
        vertex.co = (-x * 1.98, -y * 1.47, z * 1.43)
    for f in data.polygons:
        f.use_smooth = True
    data.update()
    obj.select_set(False)
    groups['Lid' if lid else 'Deck'].append(obj)

for name, parts in groups.items():
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    obj.data.name = name
    print(name, len(obj.data.polygons), obj.dimensions[:], flush=True)
    obj.select_set(False)
for name in groups:
    bpy.data.objects[name].select_set(True)
bpy.ops.export_scene.gltf(filepath=str(target), use_selection=True, export_format='GLB',
    export_materials='EXPORT', export_texcoords=False, export_animations=False,
    export_cameras=False, export_lights=False, export_yup=True)
